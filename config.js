// ใส่ 2 ค่านี้จาก Supabase > Project Settings > API Keys
// ใช้เฉพาะ Project URL และ Publishable key (หรือ anon key) เท่านั้น
// ห้ามใส่ secret key หรือ service_role key เด็ดขาด เพราะไฟล์นี้ทุกคนเปิดดูได้
window.SITE = {
  url: 'https://fhlsgjvabnsvnutrcpyp.supabase.co',
  key: 'sb_publishable_GdEjlB1giq8Bv1WEaIsnKQ_KamShG7M',
  contact: '',        // อีเมลติดต่อที่จะแสดงในหน้าความเป็นส่วนตัว
  resetEmail: false   // เปลี่ยนเป็น true หลังตั้งค่าส่งอีเมล (SMTP) แล้ว ปุ่มลืมรหัสผ่านถึงจะขึ้น
};
