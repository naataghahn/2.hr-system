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
