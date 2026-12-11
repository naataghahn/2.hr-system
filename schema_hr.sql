-- =========================================================================
-- Cloudflare D1 Schema Extension for Program 2 (2.hr-system)
-- Shared database: school-db (uses existing Teachers, Subjects, Class_Sections)
-- =========================================================================

-- 1. HR_Config (separate from Program 1 Config to avoid key collisions)
CREATE TABLE IF NOT EXISTS HR_Config (
  Key TEXT PRIMARY KEY,
  Value TEXT,
  Description TEXT
);

INSERT OR IGNORE INTO HR_Config (Key, Value, Description) VALUES
  ('SYSTEM_TITLE', 'ระบบบุคลากร (HR)', 'ชื่อระบบ'),
  ('SCHOOL_NAME', 'โรงเรียนวัฒนศึกษา', 'ชื่อโรงเรียน'),
  ('LOGO', 'https://drive.google.com/thumbnail?id=1I9gfOYHPcNMftZabvUzLgbctmOvkTbVt&sz=w500', 'โลโก้'),
  ('SCHOOL_LAT', '19.546691', 'ละติจูดโรงเรียน'),
  ('SCHOOL_LNG', '99.741604', 'ลองจิจูดโรงเรียน'),
  ('ALLOWED_RADIUS', '3000', 'รัศมีที่อนุญาต (เมตร)'),
  ('LATE_TIME', '08:00:00', 'เวลาเข้างานสาย');

-- 2. HR Attendance (Check-in / Check-out)
CREATE TABLE IF NOT EXISTS Attendance (
  AttendanceID TEXT PRIMARY KEY,
  TeacherID TEXT NOT NULL,
  Att_Date TEXT NOT NULL,
  CheckIn_Time TEXT DEFAULT '',
  CheckOut_Time TEXT DEFAULT '',
  Status TEXT DEFAULT '',
  User_Lat TEXT DEFAULT '',
  User_Lng TEXT DEFAULT ''
);

-- 3. HR Leave Requests (Log_การลา)
CREATE TABLE IF NOT EXISTS Log_Leave (
  LeaveID TEXT PRIMARY KEY,
  Timestamp TEXT,
  TeacherID TEXT NOT NULL,
  Name TEXT,
  Department TEXT,
  LeaveType TEXT,
  StartDate TEXT,
  EndDate TEXT,
  TotalDays REAL DEFAULT 1,
  Reason TEXT,
  DocumentFile TEXT DEFAULT '',
  Status TEXT DEFAULT 'รอตรวจสอบ',
  ApproverComment TEXT DEFAULT '',
  Approver TEXT DEFAULT ''
);

-- 4. Inventory Categories
CREATE TABLE IF NOT EXISTS Inv_Categories (
  CategoryID TEXT PRIMARY KEY,
  CategoryName TEXT NOT NULL,
  Type TEXT DEFAULT 'วัสดุสิ้นเปลือง'
);

-- 5. Inventory Locations
CREATE TABLE IF NOT EXISTS Inv_Locations (
  LocationID TEXT PRIMARY KEY,
  LocationName TEXT NOT NULL,
  Floor TEXT DEFAULT ''
);

-- 6. Inventory Stock (Stock_วัสดุ)
CREATE TABLE IF NOT EXISTS Inv_Stock (
  ItemID TEXT PRIMARY KEY,
  ItemName TEXT NOT NULL,
  CategoryID TEXT DEFAULT '',
  Unit TEXT DEFAULT '',
  UnitPrice REAL DEFAULT 0,
  CurrentStock INTEGER DEFAULT 0,
  MinStock INTEGER DEFAULT 10
);

-- 7. Inventory Assets (Asset_ครุภัณฑ์)
CREATE TABLE IF NOT EXISTS Inv_Assets (
  AssetID TEXT PRIMARY KEY,
  AssetName TEXT NOT NULL,
  CategoryID TEXT DEFAULT '',
  Status TEXT DEFAULT 'ว่าง',
  CurrentHolder TEXT DEFAULT '-',
  LocationID TEXT DEFAULT ''
);

-- 8. Inventory Stock Logs (Log_วัสดุ)
CREATE TABLE IF NOT EXISTS Inv_Log_Stock (
  TransID TEXT PRIMARY KEY,
  Date TEXT,
  Req_TeacherID TEXT,
  Req_Name TEXT,
  Department TEXT,
  ItemID TEXT,
  ItemName TEXT,
  Qty INTEGER DEFAULT 0,
  TotalPrice REAL DEFAULT 0,
  Issuer_Name TEXT DEFAULT '-',
  Status TEXT DEFAULT 'รออนุมัติ'
);

-- 9. Inventory Asset Logs (Log_ครุภัณฑ์)
CREATE TABLE IF NOT EXISTS Inv_Log_Assets (
  TransID TEXT PRIMARY KEY,
  Date TEXT,
  Req_TeacherID TEXT,
  Req_Name TEXT,
  Department TEXT,
  AssetID TEXT,
  AssetName TEXT,
  Issuer_Name TEXT DEFAULT '-',
  Status TEXT DEFAULT 'รออนุมัติยืม'
);

-- 10. Timetable Slots
CREATE TABLE IF NOT EXISTS Timetable_Slots (
  Slot_ID TEXT PRIMARY KEY,
  Section_ID TEXT NOT NULL,
  DayOfWeek TEXT NOT NULL,
  Period TEXT NOT NULL,
  Teaching_Room TEXT DEFAULT '',
  Semester TEXT DEFAULT '1',
  Academic_Year TEXT DEFAULT '2569'
);

-- 11. Period Settings
CREATE TABLE IF NOT EXISTS Period_Settings (
  Period_Number TEXT PRIMARY KEY,
  Start_Time TEXT,
  End_Time TEXT,
  Period_Type TEXT
);

-- 12. Log Substitution
CREATE TABLE IF NOT EXISTS Log_Substitution (
  SubID TEXT PRIMARY KEY,
  Date TEXT NOT NULL,
  Period TEXT NOT NULL,
  AbsentTeacherID TEXT,
  Section_ID TEXT,
  SubstituteTeacherID TEXT,
  Status TEXT DEFAULT '',
  Assigner TEXT DEFAULT ''
);

-- 13. Log Performance (Substitution & Performance tracking)
CREATE TABLE IF NOT EXISTS Log_Performance (
  Log_ID TEXT PRIMARY KEY,
  Date TEXT,
  Term TEXT,
  Year TEXT,
  Period TEXT,
  Absent_ID TEXT,
  Absent_Name TEXT,
  Sub_ID TEXT,
  Sub_Name TEXT,
  Subject TEXT,
  Assigner TEXT,
  Timestamp TEXT
);

-- 14. Log Urgent (Absent / Urgent teacher tasks)
CREATE TABLE IF NOT EXISTS Log_Urgent (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  Date TEXT NOT NULL,
  TeacherID TEXT NOT NULL,
  TeacherName TEXT,
  Remark TEXT DEFAULT '',
  Timestamp TEXT,
  Periods TEXT DEFAULT ''
);

-- 15. Log AllDayAdvisor
CREATE TABLE IF NOT EXISTS Log_AllDayAdvisor (
  ID TEXT PRIMARY KEY,
  Date TEXT NOT NULL,
  RoomName TEXT,
  TeacherID TEXT,
  TeacherName TEXT,
  Assigner TEXT,
  Timestamp TEXT
);

-- 16. Class Activities (Cancelled periods for class activities)
CREATE TABLE IF NOT EXISTS Class_Activities (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  className TEXT,
  periods TEXT,
  reason TEXT
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_hr_att_date_tch ON Attendance(Att_Date, TeacherID);
CREATE INDEX IF NOT EXISTS idx_hr_leave_tch ON Log_Leave(TeacherID);
CREATE INDEX IF NOT EXISTS idx_tt_slots_sec ON Timetable_Slots(Section_ID);
CREATE INDEX IF NOT EXISTS idx_tt_sub_date ON Log_Substitution(Date);
CREATE INDEX IF NOT EXISTS idx_tt_urgent_date ON Log_Urgent(Date);
CREATE INDEX IF NOT EXISTS idx_tt_act_date ON Class_Activities(date);
