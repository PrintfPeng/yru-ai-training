import React from 'react';
import { CalendarDays, ExternalLink } from 'lucide-react';

/**
 * "ปฏิทินกิจกรรม" — ฝัง Google Calendar สาธารณะของศูนย์ฯ ไว้ในหน้าแรก.
 * ปฏิทินต้องตั้งค่าเป็น "เผยแพร่สู่สาธารณะ" ใน Google Calendar จึงจะแสดงให้ผู้เยี่ยมชมเห็น.
 * Google embed ไม่รองรับ dark mode จึงวางไว้ในการ์ดพื้นขาวเสมอ.
 */
// ID จริงของปฏิทิน (ไม่ใช่ค่า cid แบบ base64 ในลิงก์แชร์)
const CALENDAR_ID = 'c_7fc84bf824113f6016a430506e61da2b2776c6080faad1129bae70c955d12853@group.calendar.google.com';

// ตรงกับ embed code จาก Google Calendar (การตั้งค่า → ผสานรวมปฏิทิน)
const EMBED_URL = 'https://calendar.google.com/calendar/embed?src=c_7fc84bf824113f6016a430506e61da2b2776c6080faad1129bae70c955d12853%40group.calendar.google.com&ctz=Asia%2FBangkok';
const OPEN_URL = `https://calendar.google.com/calendar/u/0?cid=${btoa(CALENDAR_ID).replace(/=+$/, '')}`;

const CalendarSection = () => (
  <section id="calendar" className="w-full py-16 transition-colors duration-300 scroll-mt-20">
    <div className="text-center mb-12">
      <h2 className="text-3xl md:text-4xl font-bold mb-4 text-gray-900 dark:text-white transition-colors duration-300 inline-flex items-center gap-3">
        <CalendarDays className="w-8 h-8 text-yrupink-500" />
        ปฏิทินกิจกรรม
      </h2>
      <div className="w-24 h-1 bg-gradient-to-r from-yrupink-600 to-yrupink-400 mx-auto rounded-full"></div>
    </div>

    <div className="mx-auto max-w-5xl rounded-2xl overflow-hidden border border-black/5 dark:border-white/10 bg-white shadow-xl">
      <iframe
        title="ปฏิทินกิจกรรม"
        src={EMBED_URL}
        className="w-full h-[520px] md:h-[640px] border-0"
        loading="lazy"
      />
    </div>

    <div className="mt-4 text-center">
      <a
        href={OPEN_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-sm font-semibold text-yrupink-600 dark:text-yrupink-400 hover:underline"
      >
        เพิ่มปฏิทินนี้ใน Google Calendar <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  </section>
);

export default CalendarSection;
