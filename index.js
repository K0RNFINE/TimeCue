// Scheduled email reminders for SchoolOS (runs every 10 minutes)
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
const nodemailer = require('nodemailer');

initializeApp();
const db = getFirestore();

exports.sendDeadlineEmails = onSchedule(
  {schedule: 'every 10 minutes', timeZone: 'Asia/Bangkok', region: 'asia-southeast1'},
  async () => {
    const tx = nodemailer.createTransport({
      service: 'gmail',
      auth: {user: process.env.SMTP_USER, pass: process.env.SMTP_PASS},
    });
    const now = Date.now();
    const users = await db.collection('users').get();
    for (const u of users.docs) {
      const n = u.data().notify;
      if (!n || !n.email || !n.emailTo || !(n.offsets || []).length) continue;
      const tasks = await u.ref.collection('tasks').where('completed', '==', false).get();
      for (const t of tasks.docs) {
        const d = t.data();
        const ms = new Date(d.due) - now;
        if (!(ms > 0)) continue;
        const sent = d._emailSent || [];
        const reached = n.offsets.filter((m) => ms <= m * 60000 && !sent.includes(m));
        if (!reached.length) continue;
        const h = Math.floor(ms / 3600000), mi = Math.floor((ms % 3600000) / 60000);
        const left = h >= 24 ? `${Math.floor(h / 24)} วัน ${h % 24} ชม.` : `${h} ชม. ${mi} นาที`;
        const due = new Date(d.due).toLocaleString('th-TH', {timeZone: 'Asia/Bangkok'});
        try {
          await tx.sendMail({
            from: `SchoolOS <${process.env.SMTP_USER}>`,
            to: n.emailTo,
            subject: `⏰ ใกล้ถึงกำหนดส่ง: ${String(d.text).slice(0, 60)}`,
            text: `${d.text}\n\nกำหนดส่ง: ${due}\nเหลือเวลาประมาณ: ${left}`,
          });
          await t.ref.update({_emailSent: FieldValue.arrayUnion(...reached)});
        } catch (e) {
          console.error('mail failed', e.message);
        }
      }
    }
  }
);
