import { formatBangkokDateTime, getBangkokNow } from '../_utils.js';

async function getNextRunningId(db, tableName, idCol, prefix, paddingLength) {
  const { results } = await db.prepare(`SELECT ${idCol} as idVal FROM ${tableName}`).all();
  let maxNum = 0;
  for (const r of results || []) {
    const idStr = String(r.idVal || '').trim();
    if (idStr.startsWith(prefix)) {
      const num = parseInt(idStr.replace(prefix, ''), 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return prefix + String(maxNum + 1).padStart(paddingLength, '0');
}

export async function getComprehensiveInventoryData(db, teacherId, userRole) {
  try {
    const [catRes, locRes, stockRes, assetRes, logStockRes, logAssetRes] = await Promise.all([
      db.prepare('SELECT * FROM Inv_Categories').all(),
      db.prepare('SELECT * FROM Inv_Locations').all(),
      db.prepare('SELECT * FROM Inv_Stock').all(),
      db.prepare('SELECT * FROM Inv_Assets').all(),
      db.prepare('SELECT * FROM Inv_Log_Stock').all(),
      db.prepare('SELECT * FROM Inv_Log_Assets').all()
    ]);

    const categories = (catRes.results || []).map(c => ({
      id: String(c.CategoryID || '').trim(),
      name: String(c.CategoryName || '').trim(),
      type: String(c.Type || '').trim()
    }));

    const locations = (locRes.results || []).map(l => ({
      id: String(l.LocationID || '').trim(),
      name: String(l.LocationName || '').trim(),
      floor: l.Floor || ''
    }));

    const materials = (stockRes.results || []).map(m => ({
      code: String(m.ItemID || '').trim(),
      name: String(m.ItemName || '').trim(),
      catId: String(m.CategoryID || '').trim(),
      unit: String(m.Unit || '').trim(),
      price: parseFloat(m.UnitPrice || 0),
      stock: parseInt(m.CurrentStock || 0, 10),
      min: parseInt(m.MinStock || 0, 10)
    }));

    const assets = (assetRes.results || []).map(a => ({
      id: String(a.AssetID || '').trim(),
      name: String(a.AssetName || '').trim(),
      catId: String(a.CategoryID || '').trim(),
      status: String(a.Status || '').trim(),
      holder: a.CurrentHolder || '-',
      locId: String(a.LocationID || '').trim()
    }));

    const roleStr = String(userRole || '').toLowerCase();
    const isAdmin = roleStr.includes('admin') || roleStr.includes('พัสดุ');

    const requests = (logStockRes.results || []).reverse().map(r => ({
      id: String(r.TransID || '').trim(),
      date: String(r.Date || '').trim(),
      teacherId: String(r.Req_TeacherID || '').trim(),
      teacherName: String(r.Req_Name || '').trim(),
      dept: String(r.Department || '').trim(),
      itemId: String(r.ItemID || '').trim(),
      itemName: String(r.ItemName || '').trim(),
      qty: parseInt(r.Qty || 0, 10),
      totalPrice: parseFloat(r.TotalPrice || 0),
      issuer: String(r.Issuer_Name || '').trim(),
      status: String(r.Status || '').trim()
    }));

    const assetLogs = (logAssetRes.results || []).reverse()
      .filter(r => isAdmin || String(r.Req_TeacherID || '').trim() === String(teacherId || '').trim())
      .map(r => ({
        id: String(r.TransID || '').trim(),
        date: String(r.Date || '').trim(),
        teacherName: String(r.Req_Name || '').trim(),
        dept: String(r.Department || '').trim(),
        assetId: String(r.AssetID || '').trim(),
        assetName: String(r.AssetName || '').trim(),
        issuer: String(r.Issuer_Name || '').trim(),
        status: String(r.Status || '').trim()
      }));

    return { success: true, categories, locations, materials, assets, requests, assetLogs, isAdmin };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาดที่ระบบหลังบ้าน: ' + e.message };
  }
}

export async function saveMaterialStockBackend(db, data) {
  try {
    if (data.mode === 'new') {
      data.code = await getNextRunningId(db, 'Inv_Stock', 'ItemID', 'MAT-OFF-', 3);
      await db.prepare('INSERT INTO Inv_Stock (ItemID, ItemName, CategoryID, Unit, UnitPrice, CurrentStock, MinStock) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(data.code, data.name, data.catId, data.unit, parseFloat(data.price || 0), parseInt(data.quantity || 0, 10), 10).run();
      return { success: true, message: 'ขึ้นทะเบียนพัสดุชิ้นใหม่สำเร็จ! รหัสคือ: ' + data.code };
    } else if (data.mode === 'refill') {
      const existing = await db.prepare('SELECT CurrentStock FROM Inv_Stock WHERE TRIM(ItemID) = ?').bind(String(data.code).trim()).first();
      const newStock = (existing ? parseInt(existing.CurrentStock || 0, 10) : 0) + parseInt(data.quantity || 0, 10);
      await db.prepare('UPDATE Inv_Stock SET CurrentStock = ? WHERE TRIM(ItemID) = ?').bind(newStock, String(data.code).trim()).run();
      return { success: true, message: 'เติมจำนวนพัสดุเดิมสำเร็จ! รหัสสินค้า: ' + data.code };
    } else if (data.mode === 'edit') {
      await db.prepare('UPDATE Inv_Stock SET ItemName = ?, CategoryID = ?, Unit = ?, UnitPrice = ?, CurrentStock = ? WHERE TRIM(ItemID) = ?')
        .bind(data.name, data.catId, data.unit, parseFloat(data.price || 0), parseInt(data.quantity || 0, 10), String(data.code).trim()).run();
      return { success: true, message: 'แก้ไขข้อมูลรายละเอียดพัสดุเรียบร้อยแล้ว' };
    }
    return { success: false, message: 'ไม่พบโหมดการทำงาน' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function saveAssetControlBackend(db, data) {
  try {
    if (data.mode === 'new') {
      const thYear = String(getBangkokNow().getFullYear() + 543).slice(-2);
      const prefix = `AST-${thYear}-`;
      data.id = await getNextRunningId(db, 'Inv_Assets', 'AssetID', prefix, 3);
      await db.prepare('INSERT INTO Inv_Assets (AssetID, AssetName, CategoryID, Status, CurrentHolder, LocationID) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(data.id, data.name, data.catId, 'ว่าง', '-', data.locId).run();
      return { success: true, message: 'ขึ้นทะเบียนครุภัณฑ์สำเร็จ! รหัสคือ: ' + data.id };
    } else if (data.mode === 'edit') {
      await db.prepare('UPDATE Inv_Assets SET AssetName = ?, CategoryID = ?, LocationID = ? WHERE TRIM(AssetID) = ?')
        .bind(data.name, data.catId, data.locId, String(data.id).trim()).run();
      return { success: true, message: 'แก้ไขข้อมูลรายละเอียดครุภัณฑ์เรียบร้อย' };
    }
    return { success: false, message: 'ไม่พบโหมดการทำงาน' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function importMaterialsBatchBackend(db, items) {
  try {
    const prefix = 'MAT-OFF-';
    const { results } = await db.prepare('SELECT ItemID FROM Inv_Stock').all();
    let maxNum = 0;
    for (const r of results || []) {
      const idStr = String(r.ItemID || '').trim();
      if (idStr.startsWith(prefix)) {
        const n = parseInt(idStr.replace(prefix, ''), 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    }
    const stmts = (items || []).map(item => {
      maxNum++;
      const code = prefix + String(maxNum).padStart(3, '0');
      return db.prepare('INSERT INTO Inv_Stock (ItemID, ItemName, CategoryID, Unit, UnitPrice, CurrentStock, MinStock) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(code, item.name, item.catId, item.unit, parseFloat(item.price || 0), parseInt(item.quantity || 0, 10), parseInt(item.min || 10, 10));
    });
    if (stmts.length > 0) await db.batch(stmts);
    return { success: true, message: `นำเข้าพัสดุสิ้นเปลืองใหม่สำเร็จทั้งหมด ${stmts.length} รายการ` };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function importAssetsBatchBackend(db, items) {
  try {
    const thYear = String(getBangkokNow().getFullYear() + 543).slice(-2);
    const prefix = `AST-${thYear}-`;
    const { results } = await db.prepare('SELECT AssetID FROM Inv_Assets').all();
    let maxNum = 0;
    for (const r of results || []) {
      const idStr = String(r.AssetID || '').trim();
      if (idStr.startsWith(prefix)) {
        const n = parseInt(idStr.replace(prefix, ''), 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    }
    const stmts = (items || []).map(item => {
      maxNum++;
      const id = prefix + String(maxNum).padStart(3, '0');
      return db.prepare('INSERT INTO Inv_Assets (AssetID, AssetName, CategoryID, Status, CurrentHolder, LocationID) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, item.name, item.catId, 'ว่าง', '-', item.locId);
    });
    if (stmts.length > 0) await db.batch(stmts);
    return { success: true, message: `ขึ้นทะเบียนครุภัณฑ์ถาวรชุดใหม่สำเร็จทั้งหมด ${stmts.length} รายการ` };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function deleteMaterialStockBackend(db, itemId) {
  try {
    await db.prepare('DELETE FROM Inv_Stock WHERE TRIM(ItemID) = ?').bind(String(itemId).trim()).run();
    return { success: true, message: 'ลบข้อมูลวัสดุสำเร็จ' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function deleteAssetRecordBackend(db, assetId) {
  try {
    await db.prepare('DELETE FROM Inv_Assets WHERE TRIM(AssetID) = ?').bind(String(assetId).trim()).run();
    return { success: true, message: 'ลบข้อมูลครุภัณฑ์สำเร็จ' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function deleteCategoryControlBackend(db, catId) {
  try {
    await db.prepare('DELETE FROM Inv_Categories WHERE TRIM(CategoryID) = ?').bind(String(catId).trim()).run();
    return { success: true, message: 'ลบหมวดหมู่สำเร็จ' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function saveCategoryControlBackend(db, data) {
  try {
    const existing = await db.prepare('SELECT CategoryID FROM Inv_Categories WHERE TRIM(CategoryID) = ?')
      .bind(String(data.id || '').trim()).first();
    if (existing) {
      await db.prepare('UPDATE Inv_Categories SET CategoryName = ?, Type = ? WHERE TRIM(CategoryID) = ?')
        .bind(data.name, data.type, String(data.id).trim()).run();
      return { success: true, message: 'แก้ไขสำเร็จ' };
    } else {
      const prefix = data.type === 'วัสดุสิ้นเปลือง' ? 'CAT-MAT-' : 'CAT-AST-';
      const newId = await getNextRunningId(db, 'Inv_Categories', 'CategoryID', prefix, 2);
      await db.prepare('INSERT INTO Inv_Categories (CategoryID, CategoryName, Type) VALUES (?, ?, ?)')
        .bind(newId, data.name, data.type).run();
      return { success: true, message: 'เพิ่มหมวดหมู่สำเร็จ' };
    }
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function submitTeacherRequisition(db, data) {
  try {
    const now = getBangkokNow();
    const dateStr = formatBangkokDateTime(now);
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = `REQ-${yy}${mm}-`;
    const reqId = await getNextRunningId(db, 'Inv_Log_Stock', 'TransID', prefix, 3);

    await db.prepare('INSERT INTO Inv_Log_Stock (TransID, Date, Req_TeacherID, Req_Name, Department, ItemID, ItemName, Qty, TotalPrice, Issuer_Name, Status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(reqId, dateStr, data.teacherId, data.teacherName, data.dept, data.itemId, data.itemName, parseInt(data.qty || 0, 10), parseFloat(data.totalPrice || 0), '-', 'รออนุมัติ').run();

    return { success: true, message: 'ส่งคำขอเบิกสำเร็จ รหัสคำขอ: ' + reqId };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function submitAssetBorrowRequestBackend(db, data) {
  try {
    const now = getBangkokNow();
    const dateStr = formatBangkokDateTime(now);
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = `BRW-${yy}${mm}-`;
    const reqId = await getNextRunningId(db, 'Inv_Log_Assets', 'TransID', prefix, 3);

    await db.batch([
      db.prepare('INSERT INTO Inv_Log_Assets (TransID, Date, Req_TeacherID, Req_Name, Department, AssetID, AssetName, Issuer_Name, Status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(reqId, dateStr, data.teacherId, data.teacherName, data.dept, data.assetId, data.assetName, '-', 'รออนุมัติยืม'),
      db.prepare("UPDATE Inv_Assets SET Status = 'รออนุมัติยืม', CurrentHolder = ? WHERE TRIM(AssetID) = ?")
        .bind(data.teacherName, String(data.assetId).trim())
    ]);

    return { success: true, message: 'ส่งคำขอยืมครุภัณฑ์สำเร็จ รหัสคำขอ: ' + reqId };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function processInventoryIssuance(db, transId, resultStatus, finalQty, issuerName) {
  try {
    const logRow = await db.prepare('SELECT * FROM Inv_Log_Stock WHERE TRIM(TransID) = ?').bind(String(transId).trim()).first();
    if (!logRow) return { success: false, message: 'ไม่พบรหัสใบเบิกนี้ในระบบ' };

    const stmts = [
      db.prepare('UPDATE Inv_Log_Stock SET Qty = ?, Issuer_Name = ?, Status = ? WHERE TRIM(TransID) = ?')
        .bind(parseInt(finalQty, 10), issuerName, resultStatus, String(transId).trim())
    ];

    if (resultStatus === 'อนุมัติ' || resultStatus === 'จ่ายแล้ว') {
      const stockRow = await db.prepare('SELECT CurrentStock FROM Inv_Stock WHERE TRIM(ItemID) = ?').bind(String(logRow.ItemID).trim()).first();
      if (stockRow) {
        const newStock = Math.max(0, parseInt(stockRow.CurrentStock || 0, 10) - parseInt(finalQty || 0, 10));
        stmts.push(db.prepare('UPDATE Inv_Stock SET CurrentStock = ? WHERE TRIM(ItemID) = ?').bind(newStock, String(logRow.ItemID).trim()));
      }
    }
    await db.batch(stmts);
    return { success: true, message: 'ทำรายการ ' + resultStatus + ' เรียบร้อยแล้ว' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function processAssetBorrowGate(db, transId, assetId, actionStatus, issuerName) {
  try {
    const newStatus = actionStatus === 'อนุมัติ' ? 'กำลังยืม' : 'ปฏิเสธ';
    const assetNewStatus = actionStatus === 'อนุมัติ' ? 'ถูกยืม' : 'ว่าง';
    let holderName = '-';
    if (actionStatus === 'อนุมัติ') {
      const logRow = await db.prepare('SELECT Req_Name FROM Inv_Log_Assets WHERE TRIM(TransID) = ?').bind(String(transId).trim()).first();
      if (logRow) holderName = String(logRow.Req_Name || '-');
    }
    await db.batch([
      db.prepare('UPDATE Inv_Log_Assets SET Issuer_Name = ?, Status = ? WHERE TRIM(TransID) = ?')
        .bind(issuerName, newStatus, String(transId).trim()),
      db.prepare('UPDATE Inv_Assets SET Status = ?, CurrentHolder = ? WHERE TRIM(AssetID) = ?')
        .bind(assetNewStatus, holderName, String(assetId).trim())
    ]);
    return { success: true, message: 'บันทึกคำสั่ง ' + actionStatus + ' สำเร็จ' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function processAssetReturnBackend(db, transId, assetId, issuerName) {
  try {
    await db.batch([
      db.prepare("UPDATE Inv_Log_Assets SET Issuer_Name = ?, Status = 'คืนสำเร็จแล้ว' WHERE TRIM(TransID) = ?")
        .bind(`${issuerName} (รับคืน)`, String(transId).trim()),
      db.prepare("UPDATE Inv_Assets SET Status = 'ว่าง', CurrentHolder = '-' WHERE TRIM(AssetID) = ?")
        .bind(String(assetId).trim())
    ]);
    return { success: true, message: 'ประทับตรารับคืนครุภัณฑ์เข้าคลังสำเร็จ' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getInventoryDashboardStats(db) {
  try {
    const { results: matRows } = await db.prepare('SELECT * FROM Inv_Stock').all();
    const { results: logRows } = await db.prepare('SELECT Status FROM Inv_Log_Stock').all();

    let totalTypes = 0;
    let alertCount = 0;
    const alertItems = [];
    for (const m of matRows || []) {
      totalTypes++;
      const stock = parseInt(m.CurrentStock || 0, 10);
      const min = parseInt(m.MinStock || 5, 10);
      if (stock <= min) {
        alertCount++;
        alertItems.push({ id: m.ItemID, name: m.ItemName, stock, min, unit: m.Unit });
      }
    }

    let approvedCount = 0;
    for (const l of logRows || []) {
      const st = String(l.Status || '').trim();
      if (st === 'อนุมัติ' || st === 'จ่ายแล้ว') approvedCount++;
    }

    return { success: true, totalTypes, alertCount, budgetUsed: approvedCount, alertItems };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getInventoryUsageReport(db) {
  try {
    const { results: logRows } = await db.prepare('SELECT * FROM Inv_Log_Stock').all();
    const deptStats = {};
    const teacherStats = {};

    for (const l of logRows || []) {
      const st = String(l.Status || '').trim();
      if (st === 'อนุมัติ' || st === 'จ่ายแล้ว') {
        const tName = String(l.Req_Name || '').trim();
        const dept = String(l.Department || '').trim();
        const qty = parseInt(l.Qty || 0, 10);
        const cost = parseFloat(l.TotalPrice || 0);

        if (!deptStats[dept]) deptStats[dept] = { count: 0, cost: 0 };
        deptStats[dept].count += qty;
        deptStats[dept].cost += cost;

        if (!teacherStats[tName]) teacherStats[tName] = { dept, count: 0, cost: 0 };
        teacherStats[tName].count += qty;
        teacherStats[tName].cost += cost;
      }
    }

    const deptData = Object.keys(deptStats).map(k => ({ name: k, count: deptStats[k].count, cost: deptStats[k].cost })).sort((a, b) => b.cost - a.cost);
    const teacherData = Object.keys(teacherStats).map(k => ({ name: k, dept: teacherStats[k].dept, count: teacherStats[k].count, cost: teacherStats[k].cost })).sort((a, b) => b.cost - a.cost).slice(0, 10);
    return { success: true, deptData, teacherData };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getRequestByIdBackend(db, transId) {
  try {
    const row = await db.prepare('SELECT * FROM Inv_Log_Stock WHERE TRIM(TransID) = ?').bind(String(transId || '').trim()).first();
    if (!row) return null;
    const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    const now = getBangkokNow();
    return {
      ReportDay: String(now.getDate()),
      ReportMonth: thaiMonths[now.getMonth()],
      ReportYearBE: String(now.getFullYear() + 543),
      RequesterName: row.Req_Name || '',
      Position: 'ครู',
      Department: row.Department || '',
      Purpose: 'ใช้ในการจัดการเรียนการสอน/ปฏิบัติงาน',
      Item: row.ItemName || '',
      ItemCode: row.ItemID || '',
      RequestedQuantity: row.Qty || 0,
      ApprovedQuantity: row.Status === 'อนุมัติ' || row.Status === 'จ่ายแล้ว' ? row.Qty : '-',
      Notes: row.Status || ''
    };
  } catch (_) {
    return null;
  }
}
