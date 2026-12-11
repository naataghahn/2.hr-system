import { convertDriveUrlToDirectBackend, encryptToSHA } from '../_utils.js';

export async function getSystemConfig(db) {
  try {
    const { results } = await db.prepare('SELECT Key, Value FROM HR_Config').all();
    const configObj = {};
    for (const row of results || []) {
      if (!row.Key) continue;
      const key = String(row.Key).trim().toUpperCase();
      let val = row.Value !== null && row.Value !== undefined ? String(row.Value).trim() : '';
      if (key === 'LOGO') val = convertDriveUrlToDirectBackend(val);
      configObj[key] = val;
    }
    return { success: true, config: configObj };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาดที่ฟังก์ชัน getSystemConfig: ' + e.message };
  }
}

export async function loginUser(db, username, password) {
  try {
    const inputUser = String(username || '').trim().toLowerCase();
    const inputPass = String(password || '').trim();
    const { results: teachers } = await db.prepare('SELECT * FROM Teachers').all();

    for (const t of teachers || []) {
      const dbUser = String(t.Username || '').trim();
      const dbId = String(t.TeacherID || '').trim();
      const dbPass = String(t.Password || '').trim();
      if (!dbPass || (!dbUser && !dbId)) continue;

      if (dbUser.toLowerCase() === inputUser || dbId.toLowerCase() === inputUser) {
        const hashed = await encryptToSHA(inputPass, dbPass.length);
        if (dbPass.toLowerCase() === hashed.toLowerCase() || dbPass === inputPass) {
          return {
            success: true,
            user: {
              teacherId: dbId,
              name: t.Name || '',
              role: t.Role || '',
              pic: t.Pic || 'https://via.placeholder.com/150'
            }
          };
        }
      }
    }
    return { success: false, message: 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง' };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + e.message };
  }
}

export async function checkLineAutoLogin(db, lineUserId) {
  try {
    const uid = String(lineUserId || '').trim();
    if (!uid) return { success: false, message: 'ไม่พบ LINE User ID' };
    const t = await db.prepare('SELECT * FROM Teachers WHERE TRIM(LINE_UID) = ?').bind(uid).first();
    if (!t) return { success: false, message: 'ไม่พบข้อมูลการผูกบัญชี LINE ID นี้' };
    return {
      success: true,
      user: {
        teacherId: t.TeacherID || '',
        name: t.Name || '',
        role: t.Role || '',
        pic: t.Pic || 'https://via.placeholder.com/150'
      }
    };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + e.message };
  }
}

export async function changeUserPassword(db, teacherId, newPassword) {
  try {
    const tId = String(teacherId || '').trim();
    const newHash = await encryptToSHA(String(newPassword || '').trim(), 64);
    const res = await db.prepare('UPDATE Teachers SET Password = ? WHERE TRIM(TeacherID) = ?')
      .bind(newHash, tId).run();
    if (res.meta && res.meta.changes > 0) {
      return { success: true, message: 'อัปเดตรหัสผ่านใหม่เรียบร้อยแล้ว' };
    }
    return { success: false, message: 'ไม่พบรหัสประจำตัวครูในระบบ' };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + e.message };
  }
}

const CONFIG_KEY_DESCRIPTIONS = {
  SYSTEM_TITLE: 'ชื่อระบบที่แสดงบนหน้าเว็บ',
  SCHOOL_NAME: 'ชื่อโรงเรียน',
  LOGO: 'ลิงก์รูปภาพโลโก้',
  SCHOOL_LAT: 'พิกัด Latitude ศูนย์กลางของโรงเรียน',
  SCHOOL_LNG: 'พิกัด Longitude ศูนย์กลางของโรงเรียน',
  ALLOWED_RADIUS: 'รัศมีที่อนุญาตให้ลงเวลา (เมตร)',
  LATE_TIME: 'เวลาเข้างานปกติ (หากมาสายกว่านี้ ระบบจะบันทึกสถานะว่า สาย)'
};

export async function saveSystemConfig(db, configData, teacherId) {
  try {
    const tId = String(teacherId || '').trim();
    if (!tId) {
      return { success: false, message: 'ไม่มีสิทธิ์เข้าถึง: กรุณาเข้าสู่ระบบใหม่อีกครั้ง' };
    }
    const actor = await db.prepare('SELECT Role FROM Teachers WHERE TRIM(TeacherID) = ?').bind(tId).first();
    if (!actor || !String(actor.Role || '').toLowerCase().includes('admin')) {
      return { success: false, message: 'ไม่มีสิทธิ์เข้าถึง: เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น' };
    }

    if (!configData || typeof configData !== 'object') {
      return { success: false, message: 'ข้อมูลการตั้งค่าไม่ถูกต้อง' };
    }

    const normalized = {};
    for (const [rawKey, rawVal] of Object.entries(configData)) {
      const k = String(rawKey || '').trim().toUpperCase();
      if (k in CONFIG_KEY_DESCRIPTIONS) {
        normalized[k] = rawVal !== null && rawVal !== undefined ? String(rawVal).trim() : '';
      }
    }

    for (const numKey of ['SCHOOL_LAT', 'SCHOOL_LNG', 'ALLOWED_RADIUS']) {
      if (normalized[numKey] !== undefined && normalized[numKey] !== '') {
        const parsed = Number(normalized[numKey]);
        if (!Number.isFinite(parsed)) {
          return { success: false, message: `ค่า ${numKey} ต้องเป็นตัวเลขที่ถูกต้อง` };
        }
      }
    }

    const entries = Object.entries(normalized);
    if (entries.length === 0) {
      return { success: false, message: 'ไม่พบรายการตั้งค่าที่ต้องการบันทึก' };
    }

    const stmt = db.prepare(
      'INSERT INTO HR_Config (Key, Value, Description) VALUES (?, ?, ?) ON CONFLICT(Key) DO UPDATE SET Value = excluded.Value'
    );
    await db.batch(
      entries.map(([k, v]) => stmt.bind(k, v, CONFIG_KEY_DESCRIPTIONS[k]))
    );

    return { success: true, message: 'บันทึกการตั้งค่าระบบเรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการบันทึก Config: ' + e.message };
  }
}
