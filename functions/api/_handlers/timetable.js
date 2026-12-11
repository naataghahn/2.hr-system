import {
  formatBangkokDateTime,
  formatBangkokYYYYMMDD,
  getBangkokNow,
  normalizeDateToISO,
  normalizeDateToThaiDDMMYYYY
} from '../_utils.js';
import { getSystemConfig } from './auth.js';

function col4ClassBuilder(edu, grade, room) {
  const g = String(grade || '').trim();
  const r = String(room || '').trim();
  const e = String(edu || '').trim();
  if (!g) return 'ไม่ระบุชั้น';
  if (g.includes('/')) return g;
  const prefix = (e.includes('ประถม') || g.includes('ป')) ? 'ป.' : 'ม.';
  const cleanG = g.replace(/[^0-9]/g, '');
  const cleanR = r.replace(/[^0-9]/g, '');
  return `${prefix}${cleanG}/${cleanR}`;
}

function colUNameMatch(dbName, loginName) {
  if (!dbName || !loginName) return false;
  const a = String(dbName).trim().replace(/\s+/g, '');
  const b = String(loginName).trim().replace(/\s+/g, '');
  return a === b || a.includes(b) || b.includes(a);
}

function matchesRoomKeyword(classText, keyword) {
  if (!classText || !keyword) return false;
  const c = String(classText).replace(/\s+/g, '').toUpperCase();
  const k = String(keyword).replace(/\s+/g, '').toUpperCase();
  return c === k || c.includes(k) || k.includes(c);
}

function isDateInRange(targetThaiDDMMYYYY, logDateVal) {
  const targetISO = normalizeDateToISO(targetThaiDDMMYYYY);
  const str = String(logDateVal || '').trim();
  if (str.includes('ถึง') || str.includes(' - ')) {
    const parts = str.split(/ถึง|\s-\s/);
    if (parts.length === 2) {
      const s = normalizeDateToISO(parts[0].trim());
      const e = normalizeDateToISO(parts[1].trim());
      return targetISO >= s && targetISO <= e;
    }
  }
  return normalizeDateToISO(str) === targetISO;
}

async function buildBaseMaps(db) {
  const [tchRes, subRes, secRes] = await Promise.all([
    db.prepare('SELECT TeacherID, Name, Assigned_Class, Username FROM Teachers').all(),
    db.prepare('SELECT Subject_ID, Subject_Name FROM Subjects').all(),
    db.prepare('SELECT * FROM Class_Sections').all()
  ]);

  const teacherMap = {};
  const teacherDeptMap = {};
  const teacherEmailMap = {};
  for (const t of tchRes.results || []) {
    const tId = String(t.TeacherID || '').trim();
    if (!tId) continue;
    teacherMap[tId] = String(t.Name || '').trim() || tId;
    teacherDeptMap[tId] = String(t.Assigned_Class || 'ทั่วไป').trim() || 'ทั่วไป';
    teacherEmailMap[tId] = String(t.Username || '').trim();
  }

  const subjectMap = {};
  for (const s of subRes.results || []) {
    subjectMap[String(s.Subject_ID || '').trim()] = String(s.Subject_Name || '').trim();
  }

  const teacherHomeroomMap = {};
  const sectionMap = {};
  for (const sec of secRes.results || []) {
    const secId = String(sec.Section_ID || '').trim();
    const subId = String(sec.Subject_ID || '').trim();
    const tId = String(sec.Teacher_ID || '').trim();
    const classText = col4ClassBuilder(sec.Edu_Level, sec.Grade, sec.Room);
    const subName = subjectMap[subId] || subId;

    sectionMap[secId] = {
      teacherId: tId,
      teacherName: teacherMap[tId] || tId,
      subjectCode: subId,
      subjectText: `${subId} ${subName}`,
      subjectNameOnly: subName,
      classText
    };

    const subUpper = subName.toUpperCase();
    const subIdUpper = subId.toUpperCase();
    if (tId && (subIdUpper.includes('แนะแนว') || subUpper.includes('แนะแนว') || subIdUpper.includes('GUIDE') || subIdUpper.includes('HOMEROOM') || subUpper.includes('โฮมรูม'))) {
      if (classText !== 'ไม่ระบุชั้น') teacherHomeroomMap[tId] = classText;
    }
  }

  const autoActivities = [
    { code: 'ACT-SCOUT', name: 'ลูกเสือ-เนตรนารี', classText: 'กิจกรรมพัฒนาผู้เรียน' },
    { code: 'ACT-GUIDE', name: 'กิจกรรมแนะแนว', classText: 'กิจกรรมพัฒนาผู้เรียน' },
    { code: 'ACT-CLUB', name: 'ชุมนุม/ชมรม', classText: 'กิจกรรมพัฒนาผู้เรียน' }
  ];
  for (const tId of Object.keys(teacherMap)) {
    for (const act of autoActivities) {
      sectionMap[`${act.code}-${tId}`] = {
        teacherId: tId,
        teacherName: teacherMap[tId],
        subjectCode: act.code,
        subjectText: act.name,
        subjectNameOnly: act.name,
        classText: act.classText
      };
    }
  }

  return { teacherMap, teacherDeptMap, teacherEmailMap, subjectMap, sectionMap, teacherHomeroomMap };
}

export async function getSubstitutionDashboardStats(db, targetDateStr) {
  try {
    if (!targetDateStr) targetDateStr = formatBangkokYYYYMMDD();
    const targetISO = normalizeDateToISO(targetDateStr);
    const dateObj = new Date(`${targetISO}T12:00:00Z`);
    const daysThai = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
    const currentDayName = daysThai[dateObj.getUTCDay()];
    const dateDisplay = normalizeDateToThaiDDMMYYYY(targetISO);

    const cfgRes = await getSystemConfig(db);
    const activeYear = cfgRes.success ? String(cfgRes.config.ACTIVE_YEAR || '').trim() : '';
    const activeTerm = cfgRes.success ? String(cfgRes.config.ACTIVE_TERM || '').trim() : '';

    const { teacherMap, teacherDeptMap, sectionMap, teacherHomeroomMap } = await buildBaseMaps(db);

    const [attRes, leaveRes, slotsRes, subLogsRes, perfRes, advRes, urgentRes, classActRes] = await Promise.all([
      db.prepare('SELECT TeacherID, Att_Date, CheckIn_Time FROM Attendance WHERE Att_Date = ? OR Att_Date = ?').bind(dateDisplay, targetISO).all(),
      db.prepare("SELECT TeacherID, StartDate, EndDate, Status FROM Log_Leave WHERE Status = 'อนุมัติ'").all(),
      db.prepare('SELECT * FROM Timetable_Slots').all(),
      db.prepare('SELECT * FROM Log_Substitution').all(),
      db.prepare('SELECT Term, Year, Sub_ID FROM Log_Performance').all(),
      db.prepare('SELECT * FROM Log_AllDayAdvisor').all(),
      db.prepare('SELECT * FROM Log_Urgent').all(),
      db.prepare('SELECT * FROM Class_Activities').all()
    ]);

    const allDayAdvisorRooms = [];
    const allDayAdvisorTeachers = [];
    const advLogsToday = [];
    for (const adv of advRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(adv.Date) === dateDisplay) {
        allDayAdvisorRooms.push(String(adv.RoomName || '').trim());
        allDayAdvisorTeachers.push(String(adv.TeacherID || '').trim());
        advLogsToday.push({
          id: String(adv.ID),
          room: String(adv.RoomName || '').trim(),
          tId: String(adv.TeacherID || '').trim(),
          name: String(adv.TeacherName || '').trim(),
          assigner: String(adv.Assigner || '')
        });
      }
    }

    const absentTeacherIds = [];
    const busyAllDayTeacherIds = [];
    for (const l of leaveRes.results || []) {
      const start = normalizeDateToISO(l.StartDate);
      const end = normalizeDateToISO(l.EndDate);
      if (targetISO >= start && targetISO <= end) {
        absentTeacherIds.push(String(l.TeacherID || '').trim());
      }
    }

    const urgentMap = {};
    for (const u of urgentRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(u.Date) === dateDisplay && u.TeacherID) {
        const remark = String(u.Remark || '');
        const tId = String(u.TeacherID).trim();
        const periodsVal = String(u.Periods || 'ALL').trim() || 'ALL';
        if (remark.includes('กิจกรรม:') || remark.includes('คุมประจำชั้นทั้งวัน:')) {
          busyAllDayTeacherIds.push(tId);
          urgentMap[tId] = 'ALL';
        } else {
          absentTeacherIds.push(tId);
          urgentMap[tId] = periodsVal;
        }
      }
    }

    const isFutureDate = targetISO > formatBangkokYYYYMMDD();
    const checkedInTeacherIds = [];
    if (!isFutureDate) {
      for (const a of attRes.results || []) {
        if (a.CheckIn_Time) checkedInTeacherIds.push(String(a.TeacherID || '').trim());
      }
      for (const tId of Object.keys(teacherMap)) {
        if (!checkedInTeacherIds.includes(tId) && !absentTeacherIds.includes(tId) && !busyAllDayTeacherIds.includes(tId)) {
          absentTeacherIds.push(tId);
          urgentMap[tId] = 'ALL';
        }
      }
    }

    const historyWorkload = {};
    for (const id of Object.keys(teacherMap)) historyWorkload[id] = 0;
    for (const p of perfRes.results || []) {
      if ((!activeTerm || String(p.Term).trim() === activeTerm) && (!activeYear || String(p.Year).trim() === activeYear)) {
        const subId = String(p.Sub_ID || '').trim();
        if (historyWorkload[subId] !== undefined) historyWorkload[subId]++;
      }
    }

    const suspendedClassMap = {};
    for (const ca of classActRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(ca.date) === dateDisplay) {
        const cName = String(ca.className || '').trim();
        const cPeriods = String(ca.periods || '').trim().toUpperCase();
        const pArr = (cPeriods === 'ALL' || cPeriods === 'ทั้งหมด') ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : cPeriods.split(',').map(Number);
        if (!suspendedClassMap[cName]) suspendedClassMap[cName] = [];
        suspendedClassMap[cName] = suspendedClassMap[cName].concat(pArr);
      }
    }

    const problematicSlots = [];
    const teacherFreeCounters = {};
    for (const id of Object.keys(teacherMap)) {
      teacherFreeCounters[id] = {
        id,
        name: teacherMap[id],
        totalBusy: 0,
        busyMap: {},
        dept: teacherDeptMap[id] || 'ทั่วไป',
        activeTermLogsCount: historyWorkload[id] || 0,
        homeroom: teacherHomeroomMap[id] || '',
        score: 0,
        matchReason: ''
      };
    }

    for (const slot of slotsRes.results || []) {
      const slotId = String(slot.Slot_ID || '').trim();
      const secId = String(slot.Section_ID || '').trim();
      const dayName = String(slot.DayOfWeek || '').trim();
      const period = parseInt(slot.Period, 10);
      const slotTerm = String(slot.Semester || '').trim();
      const slotYear = String(slot.Academic_Year || '').trim();
      if (activeTerm && slotTerm !== activeTerm) continue;
      if (activeYear && slotYear !== activeYear) continue;
      if (dayName !== currentDayName) continue;

      let secInfo = sectionMap[secId];
      if (!secInfo && secId.includes('ACT-')) {
        const parts = secId.split('-');
        if (parts.length >= 3) {
          secInfo = {
            teacherId: parts[2],
            subjectText: 'กิจกรรมพัฒนาผู้เรียน (อัตโนมัติ)',
            classText: 'รวม/กิจกรรม',
            subjectCode: `${parts[0]}-${parts[1]}`
          };
        }
      }
      if (!secInfo || !secInfo.teacherId) continue;
      const tId = secInfo.teacherId;

      let isSuspendedClass = false;
      for (const sClass of Object.keys(suspendedClassMap)) {
        if (sClass && (secInfo.classText.includes(sClass) || sClass.includes(secInfo.classText))) {
          if (suspendedClassMap[sClass].includes(period)) {
            isSuspendedClass = true;
            break;
          }
        }
      }

      if (absentTeacherIds.includes(tId)) {
        const uPeriods = urgentMap[tId] || 'ALL';
        const isBusyThisPeriod = uPeriods === 'ALL' || uPeriods === 'ทั้งหมด' || uPeriods.split(',').includes(String(period));
        if (isBusyThisPeriod) {
          const hasAdvisor = allDayAdvisorRooms.some(r => matchesRoomKeyword(secInfo.classText, r));
          const isAdvisor = allDayAdvisorTeachers.includes(tId);
          if (!hasAdvisor && !isAdvisor && !isSuspendedClass) {
            problematicSlots.push({
              slotId,
              sectionId: secId,
              period,
              absentTeacherId: tId,
              absentTeacherName: teacherMap[tId] || tId,
              classText: secInfo.classText,
              subjectName: secInfo.subjectText,
              subjectCode: secInfo.subjectCode
            });
          }
        }
      }

      if (teacherFreeCounters[tId]) {
        if (!isSuspendedClass) {
          const uPeriods = urgentMap[tId];
          const isUrgentThisPeriod = uPeriods && (uPeriods === 'ALL' || uPeriods === 'ทั้งหมด' || uPeriods.split(',').includes(String(period)));
          teacherFreeCounters[tId].totalBusy++;
          if (isUrgentThisPeriod) {
            teacherFreeCounters[tId].busyMap[period] = { subjectCode: 'URG', subjectName: 'ติดภารกิจส่วนตัว', classText: 'ลางาน/ไปราชการ' };
          } else {
            teacherFreeCounters[tId].busyMap[period] = { subjectCode: secInfo.subjectCode, subjectName: secInfo.subjectText || 'ติดสอน', classText: secInfo.classText || '' };
          }
        } else {
          teacherFreeCounters[tId].busyMap[period] = { subjectName: `ว่าง (${secInfo.classText} กิจกรรม)`, classText: secInfo.classText, isFreeByActivity: true };
        }
      }
    }
    problematicSlots.sort((a, b) => a.period - b.period);

    const subLogsToday = [];
    for (const log of subLogsRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(log.Date) === dateDisplay) {
        const secId = String(log.Section_ID || '').trim();
        const subjName = sectionMap[secId] ? sectionMap[secId].subjectText : 'วิชาภารกิจ';
        const className = sectionMap[secId] ? sectionMap[secId].classText : 'รวม';
        const subIdDb = String(log.SubstituteTeacherID || '').trim();
        const absentIdDb = String(log.AbsentTeacherID || '').trim();
        const periodDb = parseInt(log.Period, 10);
        const status = String(log.Status || '');

        subLogsToday.push({
          logId: String(log.SubID),
          period: String(periodDb),
          absentId: absentIdDb,
          absentName: teacherMap[absentIdDb] || absentIdDb,
          subId: subIdDb,
          substituteName: teacherMap[subIdDb] || subIdDb,
          status,
          subject: subjName,
          room: className
        });

        if (!String(log.SubID).startsWith('CANC-') && status !== 'ยกเลิก' && subIdDb && subIdDb !== '-') {
          if (teacherFreeCounters[subIdDb] && !teacherFreeCounters[subIdDb].busyMap[periodDb]) {
            teacherFreeCounters[subIdDb].totalBusy++;
            teacherFreeCounters[subIdDb].busyMap[periodDb] = {
              subjectName: 'สอนแทน: ' + subjName,
              classText: className,
              isSub: true,
              absentName: teacherMap[absentIdDb] || absentIdDb
            };
          }
        }
      }
    }

    for (const tId of Object.keys(teacherMap)) {
      const advIdx = allDayAdvisorTeachers.indexOf(tId);
      if (advIdx !== -1 && teacherFreeCounters[tId]) {
        const assignedRoom = allDayAdvisorRooms[advIdx];
        teacherFreeCounters[tId].totalBusy = 7;
        for (let p = 1; p <= 7; p++) {
          teacherFreeCounters[tId].busyMap[p] = {
            subjectName: 'ครูประจำชั้นคุมห้องทั้งวัน',
            classText: assignedRoom,
            isAllDayAdv: true,
            assignedRoom
          };
        }
      }
    }

    const rankedTeachers = [];
    for (const id of Object.keys(teacherFreeCounters)) {
      if (!busyAllDayTeacherIds.includes(id) && teacherFreeCounters[id].name) {
        teacherFreeCounters[id].totalFreePeriods = 7 - teacherFreeCounters[id].totalBusy;
        if (teacherFreeCounters[id].totalFreePeriods > 0) rankedTeachers.push(teacherFreeCounters[id]);
      }
    }

    return { success: true, problematicSlots, rankedTeachers, subLogsToday, advLogsToday };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function saveSubstitutionBatch(db, payloadArray) {
  try {
    const cfgRes = await getSystemConfig(db);
    const activeYear = cfgRes.success ? String(cfgRes.config.ACTIVE_YEAR || '2569').trim() : '2569';
    const activeTerm = cfgRes.success ? String(cfgRes.config.ACTIVE_TERM || '1').trim() : '1';
    const { teacherMap, sectionMap } = await buildBaseMaps(db);

    const ts = Date.now();
    const timeStr = formatBangkokDateTime();
    const stmts = [];

    (payloadArray || []).forEach((data, idx) => {
      const subId = `SUB-${ts}-${idx}`;
      const subTId = String(data.substituteTeacherId || '').trim();
      const absTId = String(data.absentTeacherId || '').trim();
      const secInfo = sectionMap[String(data.sectionId || '').trim()] || { subjectNameOnly: data.sectionId };

      stmts.push(
        db.prepare('INSERT INTO Log_Substitution (SubID, Date, Period, AbsentTeacherID, Section_ID, SubstituteTeacherID, Status, Assigner) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(subId, data.date, String(data.period), absTId, data.sectionId, subTId, 'จ่ายงานสอนแทนแล้ว', data.assigner || '')
      );
      stmts.push(
        db.prepare('INSERT INTO Log_Performance (Log_ID, Date, Term, Year, Period, Absent_ID, Absent_Name, Sub_ID, Sub_Name, Subject, Assigner, Timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(subId, data.date, activeTerm, activeYear, String(data.period), absTId, teacherMap[absTId] || absTId, subTId, teacherMap[subTId] || subTId, secInfo.subjectNameOnly || secInfo.subjectText || '', data.assigner || '', timeStr)
      );
    });

    if (stmts.length > 0) await db.batch(stmts);
    return { success: true, message: `บันทึกคำสั่งสอนแทน ${(payloadArray || []).length} รายการ เรียบร้อยแล้ว` };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function deleteSubstitutionLog(db, logId) {
  try {
    const id = String(logId || '').trim();
    const res = await db.prepare('DELETE FROM Log_Substitution WHERE TRIM(SubID) = ?').bind(id).run();
    await db.prepare('DELETE FROM Log_Performance WHERE TRIM(Log_ID) = ?').bind(id).run();
    if (res.meta && res.meta.changes > 0) {
      return { success: true, message: 'ยกเลิกคำสั่งและลบสถิติสำเร็จเรียบร้อยแล้ว' };
    }
    return { success: false, message: 'ไม่พบข้อมูลที่ต้องการลบในระบบ' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function updateSubstitutionTaskWrapper(db, logId, newSubId, assigner) {
  try {
    const id = String(logId || '').trim();
    const { teacherMap } = await buildBaseMaps(db);
    await db.batch([
      db.prepare('UPDATE Log_Substitution SET SubstituteTeacherID = ?, Assigner = ? WHERE TRIM(SubID) = ?').bind(newSubId, assigner || '', id),
      db.prepare('UPDATE Log_Performance SET Sub_ID = ?, Sub_Name = ?, Assigner = ? WHERE TRIM(Log_ID) = ?').bind(newSubId, teacherMap[newSubId] || newSubId, assigner || '', id)
    ]);
    return { success: true, message: 'เปลี่ยนตัวครูสอนแทนเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function addUrgentTeacherTask(db, dateStr, tId, tName, remark, periods) {
  try {
    const dateDisplay = normalizeDateToThaiDDMMYYYY(dateStr);
    const timeStr = formatBangkokDateTime();
    await db.prepare('INSERT INTO Log_Urgent (Date, TeacherID, TeacherName, Remark, Timestamp, Periods) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(dateDisplay, String(tId).trim(), String(tName).trim(), String(remark || '').trim(), timeStr, String(periods || 'ALL').trim()).run();
    return { success: true, message: 'บันทึกภารกิจครูเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function removeUrgentTeacherTask(db, dateStr, tId) {
  try {
    const targetISO = normalizeDateToISO(dateStr);
    const { results } = await db.prepare('SELECT id, Date FROM Log_Urgent WHERE TRIM(TeacherID) = ?').bind(String(tId).trim()).all();
    const ids = (results || []).filter(r => normalizeDateToISO(r.Date) === targetISO).map(r => r.id);
    if (ids.length > 0) {
      await db.batch(ids.map(id => db.prepare('DELETE FROM Log_Urgent WHERE id = ?').bind(id)));
    }
    return { success: true, message: 'ลบรายการติดภารกิจเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function updateUrgentTeacherTaskWrapper(db, oldDateStr, tId, tName, newRemark, newPeriods) {
  try {
    const targetISO = normalizeDateToISO(oldDateStr);
    const { results } = await db.prepare('SELECT id, Date FROM Log_Urgent WHERE TRIM(TeacherID) = ?').bind(String(tId).trim()).all();
    const ids = (results || []).filter(r => normalizeDateToISO(r.Date) === targetISO).map(r => r.id);
    if (ids.length > 0) {
      await db.batch(ids.map(id => db.prepare('UPDATE Log_Urgent SET Remark = ?, Periods = ?, TeacherName = ? WHERE id = ?').bind(newRemark, newPeriods, tName, id)));
    }
    return { success: true, message: 'อัปเดตภารกิจเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getAllUrgentList(db) {
  try {
    const { results } = await db.prepare('SELECT * FROM Log_Urgent ORDER BY id DESC').all();
    const data = (results || []).map(r => ({
      dateStr: normalizeDateToThaiDDMMYYYY(r.Date),
      tId: r.TeacherID,
      tName: r.TeacherName,
      remark: r.Remark,
      periods: r.Periods || 'ALL'
    }));
    return { success: true, data };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getAllSubstitutionList(db) {
  try {
    const { teacherMap, sectionMap } = await buildBaseMaps(db);
    const { results } = await db.prepare('SELECT * FROM Log_Substitution').all();
    const data = (results || []).reverse().map(r => {
      const sec = sectionMap[String(r.Section_ID || '').trim()];
      return {
        logId: r.SubID,
        dateStr: normalizeDateToThaiDDMMYYYY(r.Date),
        period: r.Period,
        absentId: r.AbsentTeacherID,
        absentName: teacherMap[r.AbsentTeacherID] || r.AbsentTeacherID,
        subId: r.SubstituteTeacherID,
        substituteName: teacherMap[r.SubstituteTeacherID] || r.SubstituteTeacherID,
        subject: sec ? sec.subjectText : r.Section_ID,
        room: sec ? sec.classText : '-',
        status: r.Status
      };
    });
    return { success: true, data };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function saveAllDayAdvisorBulk(db, dateStr, roomName, teacherId, assigner) {
  try {
    const { teacherMap } = await buildBaseMaps(db);
    const advId = `ADV-${Date.now()}`;
    const dateDisplay = normalizeDateToThaiDDMMYYYY(dateStr);
    const tName = teacherMap[String(teacherId).trim()] || teacherId;
    await db.prepare('INSERT INTO Log_AllDayAdvisor (ID, Date, RoomName, TeacherID, TeacherName, Assigner, Timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(advId, dateDisplay, roomName, teacherId, tName, assigner || '', formatBangkokDateTime()).run();
    return { success: true, message: 'แต่งตั้งครูประจำชั้นคุมห้องทั้งวันเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function deleteAllDayAdvisor(db, advId) {
  try {
    await db.prepare('DELETE FROM Log_AllDayAdvisor WHERE TRIM(ID) = ?').bind(String(advId).trim()).run();
    return { success: true, message: 'ถอนคำสั่งเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function updateAllDayAdvisorWrapper(db, advId, newDateStr, newRoom, newTeacherId, assigner) {
  try {
    const { teacherMap } = await buildBaseMaps(db);
    const tName = teacherMap[String(newTeacherId).trim()] || newTeacherId;
    await db.prepare('UPDATE Log_AllDayAdvisor SET Date = ?, RoomName = ?, TeacherID = ?, TeacherName = ?, Assigner = ? WHERE TRIM(ID) = ?')
      .bind(normalizeDateToThaiDDMMYYYY(newDateStr), newRoom, newTeacherId, tName, assigner || '', String(advId).trim()).run();
    return { success: true, message: 'อัปเดตข้อมูลเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getAllAdvisorList(db) {
  try {
    const { results } = await db.prepare('SELECT * FROM Log_AllDayAdvisor').all();
    const data = (results || []).reverse().map(r => ({
      id: r.ID,
      dateStr: normalizeDateToThaiDDMMYYYY(r.Date),
      room: r.RoomName,
      tName: r.TeacherName,
      assigner: r.Assigner
    }));
    return { success: true, data };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function saveClassActivityBulk(db, dateStr, classNamesArray, periodsStr, reason) {
  try {
    const dateDisplay = normalizeDateToThaiDDMMYYYY(dateStr);
    const ts = Date.now();
    const stmts = (classNamesArray || []).map((cName, idx) =>
      db.prepare('INSERT INTO Class_Activities (id, date, className, periods, reason) VALUES (?, ?, ?, ?, ?)')
        .bind(`ACT-${ts}-${idx}`, dateDisplay, cName, periodsStr, reason)
    );
    if (stmts.length > 0) await db.batch(stmts);
    return { success: true, message: `บันทึกกิจกรรมงดสอน ${(classNamesArray || []).length} ห้องเรียนเรียบร้อยแล้ว` };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function deleteClassActivity(db, actId) {
  try {
    await db.prepare('DELETE FROM Class_Activities WHERE TRIM(id) = ?').bind(String(actId).trim()).run();
    return { success: true, message: 'ลบกิจกรรมและคืนค่าตารางเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getAllClassActivitiesList(db) {
  try {
    const { results } = await db.prepare('SELECT * FROM Class_Activities').all();
    const data = (results || []).reverse().map(r => ({
      id: r.id,
      dateStr: normalizeDateToThaiDDMMYYYY(r.date),
      className: r.className,
      periods: r.periods,
      reason: r.reason
    }));
    return { success: true, data };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getMyFullDailyTimeline(db, userId, userName, targetDateStr) {
  try {
    const targetISO = targetDateStr ? normalizeDateToISO(targetDateStr) : formatBangkokYYYYMMDD();
    const targetDateDisplay = normalizeDateToThaiDDMMYYYY(targetISO);
    const dateObj = new Date(`${targetISO}T12:00:00Z`);
    const dayOfWeek = dateObj.getUTCDay();
    const daysMap = { 1: 'จันทร์', 2: 'อังคาร', 3: 'พุธ', 4: 'พฤหัสบดี', 5: 'ศุกร์', 6: 'เสาร์', 0: 'อาทิตย์' };
    const thaiDayName = daysMap[dayOfWeek] || '';
    const uId = String(userId || '').trim();
    const uName = String(userName || '').trim();

    const cfgRes = await getSystemConfig(db);
    const activeYear = cfgRes.success ? String(cfgRes.config.ACTIVE_YEAR || '').trim() : '';
    const activeTerm = cfgRes.success ? String(cfgRes.config.ACTIVE_TERM || '').trim() : '';

    const { teacherMap, sectionMap } = await buildBaseMaps(db);
    const [slotsRes, urgentRes, subRes, advRes] = await Promise.all([
      db.prepare('SELECT * FROM Timetable_Slots').all(),
      db.prepare('SELECT * FROM Log_Urgent').all(),
      db.prepare('SELECT * FROM Log_Substitution').all(),
      db.prepare('SELECT * FROM Log_AllDayAdvisor').all()
    ]);

    const timeline = [];
    for (let p = 1; p <= 7; p++) {
      timeline.push({ period: p, status: 'FREE', subject: 'ว่าง / พัก', className: '-', detail: 'ไม่มีคาบสอน' });
    }

    for (const s of slotsRes.results || []) {
      const slotTerm = String(s.Semester || '').trim();
      const slotYear = String(s.Academic_Year || '').trim();
      if (activeTerm && slotTerm !== activeTerm) continue;
      if (activeYear && slotYear !== activeYear) continue;

      const secId = String(s.Section_ID || '').trim();
      const dayDb = String(s.DayOfWeek || '').trim();
      const pDb = parseInt(s.Period || 0, 10);
      const roomDb = String(s.Teaching_Room || '').trim();

      let secInfo = sectionMap[secId];
      if (!secInfo && secId.includes('ACT-')) {
        const pash = secId.split('-');
        if (pash.length >= 3) {
          const actNm = pash[1].includes('SCOUT') ? 'ลูกเสือ-เนตรนารี' : (pash[1].includes('GUIDE') ? 'กิจกรรมแนะแนว' : 'ชุมนุม/ชมรม');
          secInfo = { teacherId: pash[2], teacherName: teacherMap[pash[2]] || pash[2], subjectText: actNm, classText: roomDb || 'กิจกรรมพัฒนาผู้เรียน' };
        }
      }

      const isTeacherMatch = secInfo && (secInfo.teacherId === uId || secInfo.teacherName === uName || colUNameMatch(secInfo.teacherName, uName));
      const isDayMatch = dayDb === thaiDayName || dayDb === String(dayOfWeek) || dayDb.includes(thaiDayName);
      if (isTeacherMatch && isDayMatch && pDb >= 1 && pDb <= 7) {
        timeline[pDb - 1] = {
          period: pDb,
          status: 'NORMAL',
          subject: secInfo.subjectText,
          className: roomDb ? `${secInfo.classText} (${roomDb})` : secInfo.classText,
          detail: 'คาบสอนปกติ'
        };
      }
    }

    for (const u of urgentRes.results || []) {
      const colUId = String(u.TeacherID || '').trim();
      const colUName = String(u.TeacherName || '').trim();
      if (isDateInRange(targetDateDisplay, u.Date) && (colUId === uId || colUName === uName || colUName.includes(uName))) {
        const uPeriods = String(u.Periods || 'ALL').trim();
        const remark = String(u.Remark || '').trim();
        for (let p = 0; p < 7; p++) {
          const curP = String(p + 1);
          if (uPeriods === 'ALL' || uPeriods === 'ทั้งหมด' || uPeriods.split(',').includes(curP)) {
            timeline[p] = { period: p + 1, status: 'URGENT', subject: remark, className: 'ติดภารกิจ', detail: 'ส่วนตัว/ราชการ' };
          }
        }
      }
    }

    for (const log of subRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(log.Date) === targetDateDisplay) {
        const colSubId = String(log.SubstituteTeacherID || '').trim();
        const colSubName = teacherMap[colSubId] || colSubId;
        if (colSubId === uId || colSubName === uName || colSubName.includes(uName)) {
          const pDb = parseInt(log.Period || 0, 10);
          if (pDb >= 1 && pDb <= 7) {
            const secId = String(log.Section_ID || '').trim();
            timeline[pDb - 1] = {
              period: pDb,
              status: 'SUBSTITUTE',
              subject: sectionMap[secId] ? sectionMap[secId].subjectText : 'วิชาอัตโนมัติ',
              className: sectionMap[secId] ? sectionMap[secId].classText : secId,
              detail: `สอนแทน: ${teacherMap[String(log.AbsentTeacherID).trim()] || log.AbsentTeacherID}`
            };
          }
        }
      }
    }

    for (const adv of advRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(adv.Date) === targetDateDisplay) {
        const colTId = String(adv.TeacherID || '').trim();
        if (colTId === uId || colTId === uName) {
          for (let p = 0; p < 7; p++) {
            timeline[p] = { period: p + 1, status: 'ALLDAY', subject: 'ครูประจำชั้น', className: String(adv.RoomName || '').trim(), detail: 'คุมห้องตลอดวัน' };
          }
        }
      }
    }

    return { success: true, timeline, targetDate: targetDateDisplay, dayName: thaiDayName, debugUser: uName || uId };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getWeeklySearchableTimetable(db, searchType, searchValue, targetDateStr) {
  try {
    const baseISO = targetDateStr ? normalizeDateToISO(targetDateStr) : formatBangkokYYYYMMDD();
    const dateObj = new Date(`${baseISO}T12:00:00Z`);
    const dayOfWeek = dateObj.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const mondayObj = new Date(dateObj);
    mondayObj.setUTCDate(dateObj.getUTCDate() + diffToMonday);

    const daysMap = { 1: 'จันทร์', 2: 'อังคาร', 3: 'พุธ', 4: 'พฤหัสบดี', 5: 'ศุกร์' };
    const weekDatesStr = {};
    const weekDatesYMD = {};
    for (let i = 0; i < 5; i++) {
      const d = new Date(mondayObj);
      d.setUTCDate(mondayObj.getUTCDate() + i);
      const ymd = d.toISOString().slice(0, 10);
      weekDatesYMD[i + 1] = ymd;
      weekDatesStr[i + 1] = normalizeDateToThaiDDMMYYYY(ymd);
    }

    const sVal = String(searchValue || '').trim();
    if (!sVal) return { success: false, message: 'กรุณาระบุคำค้นหาครับ' };

    const cfgRes = await getSystemConfig(db);
    const activeYear = cfgRes.success ? String(cfgRes.config.ACTIVE_YEAR || '').trim() : '';
    const activeTerm = cfgRes.success ? String(cfgRes.config.ACTIVE_TERM || '').trim() : '';
    const { teacherMap, sectionMap } = await buildBaseMaps(db);

    const [slotsRes, urgentRes, leaveRes, subRes] = await Promise.all([
      db.prepare('SELECT * FROM Timetable_Slots').all(),
      db.prepare('SELECT * FROM Log_Urgent').all(),
      db.prepare("SELECT * FROM Log_Leave WHERE Status = 'อนุมัติ'").all(),
      db.prepare('SELECT * FROM Log_Substitution').all()
    ]);

    const weeklyTimeline = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (let d = 1; d <= 5; d++) {
      for (let p = 1; p <= 7; p++) weeklyTimeline[d].push({ period: p, status: 'FREE', subject: 'ว่าง', className: '-', detail: '' });
    }

    const getDayIndex = (dayStr) => {
      for (const k of Object.keys(daysMap)) {
        if (daysMap[k] === dayStr || dayStr.includes(daysMap[k])) return parseInt(k, 10);
      }
      return null;
    };

    for (const s of slotsRes.results || []) {
      const slotTerm = String(s.Semester || '').trim();
      const slotYear = String(s.Academic_Year || '').trim();
      if (activeTerm && slotTerm !== activeTerm) continue;
      if (activeYear && slotYear !== activeYear) continue;

      const secId = String(s.Section_ID || '').trim();
      const dIdx = getDayIndex(String(s.DayOfWeek || '').trim());
      const pDb = parseInt(s.Period || 0, 10);
      const roomDb = String(s.Teaching_Room || '').trim();

      let secInfo = sectionMap[secId];
      if (!secInfo && secId.includes('ACT-')) {
        const pash = secId.split('-');
        if (pash.length >= 3) {
          const actNm = pash[1].includes('SCOUT') ? 'ลูกเสือ-เนตรนารี' : (pash[1].includes('GUIDE') ? 'กิจกรรมแนะแนว' : 'ชุมนุม/ชมรม');
          secInfo = { teacherId: pash[2], teacherName: teacherMap[pash[2]] || pash[2], subjectText: actNm, classText: roomDb || 'กิจกรรมพัฒนาผู้เรียน' };
        }
      }

      if (dIdx >= 1 && dIdx <= 5 && pDb >= 1 && pDb <= 7) {
        if (searchType === 'TEACHER' && secInfo && (secInfo.teacherId === sVal || secInfo.teacherName === sVal || colUNameMatch(secInfo.teacherName, sVal))) {
          weeklyTimeline[dIdx][pDb - 1] = { period: pDb, status: 'NORMAL', subject: secInfo.subjectText, className: roomDb ? `${secInfo.classText} (${roomDb})` : secInfo.classText, detail: '' };
        } else if (searchType === 'ROOM') {
          const classText = secInfo ? secInfo.classText : roomDb;
          if (classText === sVal || classText.replace(/\s/g, '') === sVal.replace(/\s/g, '') || roomDb === sVal) {
            weeklyTimeline[dIdx][pDb - 1] = { period: pDb, status: 'NORMAL', subject: secInfo ? secInfo.subjectText : 'วิชาปกติ', className: secInfo ? secInfo.teacherName : 'ไม่ระบุครู', detail: '' };
          }
        }
      }
    }

    if (searchType === 'TEACHER') {
      for (const u of urgentRes.results || []) {
        const colUId = String(u.TeacherID || '').trim();
        const colUName = String(u.TeacherName || '').trim();
        const uPeriods = String(u.Periods || 'ALL').trim();
        const remark = String(u.Remark || '').trim();
        for (let d = 1; d <= 5; d++) {
          if (isDateInRange(weekDatesStr[d], u.Date) && (colUId === sVal || colUName === sVal || colUName.includes(sVal))) {
            for (let p = 0; p < 7; p++) {
              if (uPeriods === 'ALL' || uPeriods === 'ทั้งหมด' || uPeriods.split(',').includes(String(p + 1))) {
                weeklyTimeline[d][p] = { period: p + 1, status: 'URGENT', subject: remark, className: 'ส่วนกลาง', detail: 'ติดภารกิจ' };
              }
            }
          }
        }
      }

      for (const l of leaveRes.results || []) {
        const lId = String(l.TeacherID || '').trim();
        const lName = String(l.Name || '').trim();
        const isMatch = lId === sVal || lName === sVal || lName.includes(sVal) || sVal.includes(lName) || colUNameMatch(lName, sVal);
        if (isMatch) {
          const startYMD = normalizeDateToISO(l.StartDate);
          const endYMD = normalizeDateToISO(l.EndDate);
          for (let d = 1; d <= 5; d++) {
            const dayYMD = weekDatesYMD[d];
            if (dayYMD >= startYMD && dayYMD <= endYMD) {
              for (let p = 0; p < 7; p++) {
                weeklyTimeline[d][p] = { period: p + 1, status: 'URGENT', subject: l.LeaveType || 'ติดภารกิจ', className: 'ติดภารกิจ', detail: l.Reason || 'ลา/ไปราชการ' };
              }
            }
          }
        }
      }
    }

    for (const log of subRes.results || []) {
      const logDate = normalizeDateToThaiDDMMYYYY(log.Date);
      for (let d = 1; d <= 5; d++) {
        if (weekDatesStr[d] === logDate) {
          const secId = String(log.Section_ID || '').trim();
          const pDb = parseInt(log.Period || 0, 10);
          if (pDb >= 1 && pDb <= 7) {
            if (searchType === 'TEACHER' && (String(log.SubstituteTeacherID).trim() === sVal || (teacherMap[String(log.SubstituteTeacherID).trim()] || '').includes(sVal))) {
              weeklyTimeline[d][pDb - 1] = { period: pDb, status: 'SUBSTITUTE', subject: sectionMap[secId] ? sectionMap[secId].subjectText : 'วิชาจัดอัตโนมัติ', className: sectionMap[secId] ? sectionMap[secId].classText : secId, detail: teacherMap[String(log.AbsentTeacherID).trim()] || log.AbsentTeacherID };
            } else if (searchType === 'ROOM' && ((sectionMap[secId] ? sectionMap[secId].classText : secId) === sVal || (sectionMap[secId] ? sectionMap[secId].classText : secId).replace(/\s/g, '') === sVal.replace(/\s/g, ''))) {
              weeklyTimeline[d][pDb - 1] = { period: pDb, status: 'SUBSTITUTE', subject: sectionMap[secId] ? sectionMap[secId].subjectText : 'วิชาจัดอัตโนมัติ', className: teacherMap[String(log.SubstituteTeacherID).trim()] || log.SubstituteTeacherID, detail: 'ครูสอนแทน' };
            }
          }
        }
      }
    }

    return { success: true, weeklyTimeline, dateRangeDisplay: `${weekDatesStr[1]} ถึง ${weekDatesStr[5]}`, searchTitle: sVal, searchType };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function initSearchPageData(db, userId) {
  try {
    const { results: tRows } = await db.prepare('SELECT TeacherID, Name FROM Teachers').all();
    const teachers = (tRows || [])
      .map(t => ({ id: String(t.TeacherID).trim(), name: String(t.Name || '').trim() }))
      .filter(t => t.id && t.name)
      .sort((a, b) => a.name.localeCompare(b.name, 'th'));

    let homeroom = '';
    if (userId) {
      const { results: secs } = await db.prepare('SELECT * FROM Class_Sections WHERE TRIM(Teacher_ID) = ?')
        .bind(String(userId).trim()).all();
      for (const sec of secs || []) {
        const subUpper = String(sec.Subject_ID || '').toUpperCase();
        if (subUpper.includes('แนะแนว') || subUpper.includes('GUIDE') || subUpper.includes('HOMEROOM')) {
          homeroom = col4ClassBuilder(sec.Edu_Level, sec.Grade, sec.Room);
          break;
        }
      }
    }
    return { success: true, teachers, homeroom };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getPerformanceSummaryReport(db, targetTerm, targetYear, targetMonth) {
  try {
    const cfgRes = await getSystemConfig(db);
    const activeYear = targetYear || (cfgRes.success ? String(cfgRes.config.ACTIVE_YEAR || '2569').trim() : '2569');
    const activeTerm = targetTerm || (cfgRes.success ? String(cfgRes.config.ACTIVE_TERM || '1').trim() : '1');
    const filterMonth = targetMonth ? String(targetMonth).padStart(2, '0') : null;

    const { results: tRows } = await db.prepare('SELECT TeacherID, Name, Assigned_Class FROM Teachers').all();
    const { results: pRows } = await db.prepare('SELECT * FROM Log_Performance').all();

    const teacherStats = {};
    for (const t of tRows || []) {
      const tId = String(t.TeacherID || '').trim();
      if (tId) {
        teacherStats[tId] = {
          id: tId,
          name: String(t.Name || '').trim() || tId,
          dept: String(t.Assigned_Class || 'ทั่วไป').trim(),
          absentCount: 0,
          subCount: 0
        };
      }
    }

    for (const p of pRows || []) {
      if (String(p.Term || '').trim() === activeTerm && String(p.Year || '').trim() === activeYear) {
        if (filterMonth) {
          const iso = normalizeDateToISO(p.Date);
          const parts = iso.split('-');
          if (parts.length === 3 && parts[1] !== filterMonth) continue;
        }
        const absentId = String(p.Absent_ID || '').trim();
        const subId = String(p.Sub_ID || '').trim();
        if (teacherStats[absentId]) teacherStats[absentId].absentCount++;
        if (teacherStats[subId]) teacherStats[subId].subCount++;
      }
    }

    const reportList = Object.values(teacherStats)
      .filter(t => t.name !== '-' && t.name !== '')
      .sort((a, b) => b.subCount - a.subCount || a.absentCount - b.absentCount);

    const thaiMonths = { '01': 'มกราคม', '02': 'กุมภาพันธ์', '03': 'มีนาคม', '04': 'เมษายน', '05': 'พฤษภาคม', '06': 'มิถุนายน', '07': 'กรกฎาคม', '08': 'สิงหาคม', '09': 'กันยายน', '10': 'ตุลาคม', '11': 'พฤศจิกายน', '12': 'ธันวาคม' };
    return {
      success: true,
      data: reportList,
      term: activeTerm,
      year: activeYear,
      monthCode: filterMonth || '',
      monthName: filterMonth ? thaiMonths[filterMonth] : 'ทั้งภาคเรียน',
      printDate: normalizeDateToThaiDDMMYYYY(getBangkokNow())
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getDailyDashboard(db, dateStr) {
  try {
    const targetISO = dateStr ? normalizeDateToISO(dateStr) : formatBangkokYYYYMMDD();
    const thDate = normalizeDateToThaiDDMMYYYY(targetISO);
    const { teacherMap, sectionMap } = await buildBaseMaps(db);

    const [urgentRes, subRes] = await Promise.all([
      db.prepare('SELECT * FROM Log_Urgent').all(),
      db.prepare('SELECT * FROM Log_Substitution').all()
    ]);

    const bulkActivities = {};
    const urgentTeachers = [];
    const substitutions = [];

    for (const u of urgentRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(u.Date) === thDate) {
        const tId = String(u.TeacherID || '').trim();
        const tName = String(u.TeacherName || '').trim();
        const remark = String(u.Remark || '');
        if (remark.startsWith('กิจกรรม:')) {
          const actName = remark.replace('กิจกรรม:', '').split('[')[0].trim();
          const roomName = remark.includes('[') ? remark.split('[')[1].replace(']', '').trim() : '';
          if (!bulkActivities[actName]) bulkActivities[actName] = { dateStr: targetISO, dateDisplay: thDate, activityName: actName, teachers: [], cancelledRooms: [] };
          bulkActivities[actName].teachers.push({ id: tId, name: tName, room: roomName });
        } else {
          urgentTeachers.push({ id: tId, name: tName, remark });
        }
      }
    }

    for (const s of subRes.results || []) {
      if (normalizeDateToThaiDDMMYYYY(s.Date) === thDate) {
        const subId = String(s.SubID || '').trim();
        const reason = String(s.Status || '');
        if (subId.startsWith('CANC-') && reason.startsWith('งดสอน:')) {
          const actName = reason.replace('งดสอน:', '').split('[')[0].trim();
          const roomsStr = reason.includes('[') ? reason.split('[')[1].replace(']', '').trim() : '';
          if (!bulkActivities[actName]) bulkActivities[actName] = { dateStr: targetISO, dateDisplay: thDate, activityName: actName, teachers: [], cancelledRooms: [] };
          roomsStr.split(',').forEach(r => {
            if (r && !bulkActivities[actName].cancelledRooms.includes(r.trim())) bulkActivities[actName].cancelledRooms.push(r.trim());
          });
        } else if (subId.startsWith('SUB-') || reason === 'จ่ายงานสอนแทนแล้ว') {
          const secId = String(s.Section_ID || '').trim();
          const subNameDb = String(s.SubstituteTeacherID || '').trim();
          const absIdDb = String(s.AbsentTeacherID || '').trim();
          substitutions.push({
            logId: subId,
            period: s.Period,
            absentName: teacherMap[absIdDb] || absIdDb,
            subName: teacherMap[subNameDb] || subNameDb,
            subject: sectionMap[secId] ? sectionMap[secId].subjectNameOnly : (secId.includes('ACT-') ? 'กิจกรรมพัฒนาผู้เรียน' : 'ไม่ระบุวิชา'),
            room: sectionMap[secId] ? sectionMap[secId].classText : 'รวม'
          });
        }
      }
    }

    substitutions.sort((a, b) => parseInt(a.period, 10) - parseInt(b.period, 10));
    return { success: true, dateDisplay: thDate, bulkActivities: Object.values(bulkActivities), urgentTeachers, substitutions };
  } catch (e) {
    return { success: false, message: e.message };
  }
}
