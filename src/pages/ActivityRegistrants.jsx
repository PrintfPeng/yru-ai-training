import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Search,
  Filter,
  Pencil,
  Trash2,
  X,
  User,
  Mail,
  Phone,
  Building2,
  Briefcase,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Clock as ClockIcon,
  AlertTriangle,
  Save,
  Users,
  UserPlus,
  Download,
  Loader2,
} from 'lucide-react';
import { registrationsApi, participantsApi, activitiesApi } from '../api';
import { useToast } from '../contexts/ToastContext';
import { errorMessage } from '../utils/errorMessage';

const inputCls =
  'w-full bg-white dark:bg-yrugray-800 border border-slate-300 dark:border-yrugray-700 text-[15px] rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-yrugray-500 focus:outline-none focus:border-yrupink-500 focus:ring-1 focus:ring-yrupink-500 transition-all';

// Map Thai UI status labels ⇄ API enum values
const STATUS_UI_TO_API = { 'รอตรวจสอบ': 'pending', 'อนุมัติ': 'confirmed', 'ปฏิเสธ': 'cancelled' };
const STATUS_API_TO_UI = { pending: 'รอตรวจสอบ', confirmed: 'อนุมัติ', attended: 'อนุมัติ', cancelled: 'ปฏิเสธ' };

// Client-side CSV export — no backend endpoint needed. Uses UTF-8 BOM so
// Excel opens Thai correctly, and quotes every value defensively.
const csvEscape = (v) => {
  const s = v == null ? '' : String(v);
  return `"${s.replace(/"/g, '""')}"`;
};
const CORE_FORM_KEYS = new Set(['prefix', 'first_name', 'last_name', 'phone', 'email']);

const parseSchema = (s) => {
  if (!s) return null;
  if (typeof s === 'object') return s;
  try { return JSON.parse(s); } catch { return null; }
};

// Non-core questions of the registration form, in form order, with their
// current labels. Shared by the table and the CSV so both match the form.
function customFieldsOf(schema) {
  const seen = new Set();
  const out = [];
  for (const f of (parseSchema(schema)?.fields || [])) {
    if (!f.key || CORE_FORM_KEYS.has(f.key) || seen.has(f.key)) continue;
    seen.add(f.key);
    out.push({ key: f.key, label: String(f.label || f.key).replace(/^สมาชิกคนที่\s*\d+\s*·\s*/, '') });
  }
  return out;
}

// Answer for a form question: the registrant's form_data first, then the
// participant's own column (organization/position) for older registrations.
const fieldValue = (r, key) => {
  const v = r.formData?.[key];
  if (Array.isArray(v)) return v.join(', ');
  if (v != null && v !== '') return v;
  if (key === 'organization') return r.organization || '';
  if (key === 'position') return r.position || '';
  return '';
};

// Excel turns digit strings into numbers (0812345678 → 8.12E+08, leading zero
// lost). ="..." makes Excel keep it as text exactly as stored.
const asExcelText = (v) => (v ? `="${String(v).replace(/"/g, '')}"` : '');

// Builds the CSV from what is passed in: callers fetch the latest activity
// (form schema) and registrants right before calling this.
function exportCsv(activity, rows) {
  const isTeam = activity?.registration_type === 'team';
  const custom = customFieldsOf(activity?.register_form_schema);
  const keys = new Set(custom.map((c) => c.key));
  // Keep organization / position even when the form has no such question,
  // as long as some registrant has a value (admin-added or older records).
  if (!keys.has('organization') && rows.some((r) => r.organization)) {
    custom.push({ key: 'organization', label: 'ชื่อโรงเรียน หรือ หน่วยงาน' });
  }
  if (!keys.has('position') && rows.some((r) => r.position)) {
    custom.push({ key: 'position', label: 'ตำแหน่ง' });
  }

  const headers = [
    ...(isTeam ? ['ชื่อทีม'] : []),
    'ชื่อ - นามสกุล', 'อีเมล', 'เบอร์โทร',
    ...custom.map((c) => c.label),
    'วันที่สมัคร', 'สถานะ', 'เลขเกียรติบัตร', 'หมายเหตุ',
  ];
  const body = rows.map((r) => [
    ...(isTeam ? [r.teamName] : []),
    r.fullName, r.email, asExcelText(r.phone),
    ...custom.map((c) => fieldValue(r, c.key)),
    r.registeredAtFull || r.registeredAt, r.status, r.certificateCode, r.note,
  ].map(csvEscape).join(','));
  const csv = '﻿' + [headers.map(csvEscape).join(','), ...body].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  const safeName = (activity.title || 'activity').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  a.href = URL.createObjectURL(blob);
  a.download = `registrants-${safeName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}

const ActivityRegistrants = ({ activity, onBack, embedded = false }) => {
  const toast = useToast();
  const [registrants, setRegistrants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ทั้งหมด');
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(null);

  // Normalize API row → the shape the table/modal UI expects
  const normalize = (r) => ({
    id: r.id,
    participant_id: r.participant_id,
    fullName: `${r.first_name} ${r.last_name}`.trim(),
    first_name: r.first_name,
    last_name: r.last_name,
    email: r.email,
    phone: r.phone,
    organization: r.organization,
    position: r.position,
    teamName: r.team_name || '',
    certificateCode: r.certificate_code || '',
    registeredAt: r.registered_at ? new Date(r.registered_at).toLocaleDateString('th-TH') : '',
    // วันที่ + เวลาที่สมัคร สำหรับ CSV เช่น "9 ธ.ค. 2569 14:05" (Excel ไม่แปลงเป็นวันที่ จึงไม่ขึ้น ######)
    registeredAtFull: r.registered_at
      ? new Date(r.registered_at).toLocaleString('th-TH', {
          day: 'numeric', month: 'short', year: 'numeric',
          hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok',
        })
      : '',
    status: STATUS_API_TO_UI[r.registration_status] || r.registration_status,
    note: r.note,
    formData: (r.form_data && typeof r.form_data === 'object')
      ? r.form_data
      : (() => { try { return JSON.parse(r.form_data); } catch { return {}; } })(),
    _apiStatus: r.registration_status,
  });

  const reload = () => {
    setLoading(true);
    setLoadError(null);
    registrationsApi.listForActivity(activity.id)
      .then((rows) => setRegistrants((rows || []).map(normalize)))
      .catch((e) => setLoadError(e))
      .finally(() => setLoading(false));
  };
  useEffect(() => { reload(); }, [activity.id]);

  const statuses = ['ทั้งหมด', 'รอตรวจสอบ', 'อนุมัติ', 'ปฏิเสธ'];

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return registrants.filter((r) =>
      !q ||
      r.fullName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.organization || '').toLowerCase().includes(q)
    );
  }, [registrants, searchQuery]);

  const counts = useMemo(
    () => ({
      total: registrants.length,
      pending: registrants.filter((r) => r.status === 'รอตรวจสอบ').length,
      approved: registrants.filter((r) => r.status === 'อนุมัติ').length,
      rejected: registrants.filter((r) => r.status === 'ปฏิเสธ').length,
    }),
    [registrants]
  );

  // Custom columns from this activity's registration form (non-core questions).
  // Different activities name fields differently (หน่วยงาน vs ต้นสังกัด), so we
  // derive the columns from the schema and read values out of each row's
  // form_data instead of a fixed column.
  const customFields = useMemo(
    () => customFieldsOf(activity?.raw?.register_form_schema || activity?.register_form_schema),
    [activity]
  );

  const [hiddenCols, setHiddenCols] = useState(new Set());
  const toggleCol = (key) => setHiddenCols((prev) => {
    const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n;
  });
  const visibleCustom = customFields.filter((f) => !hiddenCols.has(f.key));
  const cellValue = fieldValue;

  // Export always re-fetches the activity (latest form questions/labels) and
  // its registrants, so the file reflects the database at the moment of click.
  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      const [fresh, rows] = await Promise.all([
        activitiesApi.getById(activity.id),
        registrationsApi.listForActivity(activity.id),
      ]);
      const all = (rows || []).map(normalize);
      setRegistrants(all); // keep the on-screen table in step with the file
      const q = searchQuery.toLowerCase();
      const picked = all.filter((r) =>
        !q ||
        r.fullName.toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        (r.organization || '').toLowerCase().includes(q)
      );
      if (picked.length === 0) {
        toast.error('ไม่มีผู้ลงทะเบียนให้ส่งออก', { title: 'ส่งออกไม่สำเร็จ' });
        return;
      }
      exportCsv({ ...(activity.raw || {}), ...fresh, title: fresh?.title || activity.title }, picked);
    } catch (e) {
      toast.error(errorMessage(e, 'ส่งออก CSV ไม่สำเร็จ'), { title: 'ส่งออกไม่สำเร็จ' });
    } finally {
      setExporting(false);
    }
  };

  const updateStatus = async (id, uiStatus) => {
    try {
      await registrationsApi.updateStatus(id, STATUS_UI_TO_API[uiStatus] || uiStatus);
      reload();
    } catch (e) {
      toast.error(errorMessage(e, 'เปลี่ยนสถานะไม่สำเร็จ'), { title: 'ไม่สำเร็จ' });
    }
  };

  const updateRegistrant = async (updated) => {
    try {
      // 1) Update the participant's personal data (name/email/phone/org/position).
      if (updated.participant_id) {
        const parts = (updated.fullName || '').trim().split(/\s+/);
        await participantsApi.update(updated.participant_id, {
          first_name:   parts[0] || '',
          last_name:    parts.slice(1).join(' ') || '-',
          email:        updated.email,
          phone:        (updated.phone || '').replace(/\D/g, ''),
          organization: updated.organization || null,
          position:     updated.position || null,
        });
      }
      // 2) Update the registration's status + note.
      await registrationsApi.updateStatus(
        updated.id,
        STATUS_UI_TO_API[updated.status] || updated.status,
        updated.note ?? undefined
      );
      setEditing(null);
      reload();
      toast.success('บันทึกการแก้ไขเรียบร้อยแล้ว', { title: 'สำเร็จ' });
    } catch (e) {
      toast.error(errorMessage(e, 'บันทึกไม่สำเร็จ'), { title: 'บันทึกไม่สำเร็จ' });
    }
  };

  const addRegistrant = async (data) => {
    const parts = (data.fullName || '').trim().split(/\s+/);
    try {
      await registrationsApi.adminCreate(activity.id, {
        prefix:       data.prefix || null,
        first_name:   parts[0] || '',
        last_name:    parts.slice(1).join(' ') || '-',
        email:        data.email,
        phone:        (data.phone || '').replace(/\D/g, ''),
        organization: data.organization || null,
        position:     data.position || null,
      }, data.note || null);
      setAdding(false);
      reload();
      toast.success('เพิ่มผู้ลงทะเบียนเรียบร้อยแล้ว', { title: 'สำเร็จ' });
    } catch (e) {
      toast.error(errorMessage(e, 'เพิ่มไม่สำเร็จ'), { title: 'เพิ่มไม่สำเร็จ' });
      throw e; // keep the modal open on failure
    }
  };

  const removeRegistrant = async () => {
    try {
      await registrationsApi.remove(deleting.id);
      setDeleting(null);
      reload();
    } catch (e) {
      toast.error(errorMessage(e, 'ลบไม่สำเร็จ'), { title: 'ลบไม่สำเร็จ' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header — hidden when embedded inside another page's own layout */}
      {!embedded && (
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 rounded-lg bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 border border-slate-300 dark:border-yrugray-700 text-slate-600 dark:text-yrugray-300 hover:text-slate-900 dark:hover:text-white transition-colors"
              title="กลับหน้าจัดการหลักสูตร"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <p className="text-sm text-slate-600 dark:text-yrugray-400 mb-0.5">รายชื่อผู้ลงทะเบียน</p>
              <h2 className="text-[22px] md:text-2xl font-bold text-slate-900 dark:text-white line-clamp-1 leading-tight">{activity.title}</h2>
              <p className="text-sm text-yrupink-600 dark:text-yrupink-400 mt-0.5 font-medium">
                {activity.date && <>{activity.date} • </>}
                ที่นั่ง {activity.seats || '∞'} คน
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAdding(true)}
              className="px-4 py-2 bg-yrupink-600 hover:bg-yrupink-500 text-white text-[15px] font-semibold rounded-lg transition-colors flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              เพิ่มผู้ลงทะเบียน
            </button>
            <button
              onClick={handleExport}
              disabled={exporting || filtered.length === 0}
              className="px-4 py-2 bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 text-slate-800 dark:text-white text-[15px] font-semibold rounded-lg border border-slate-300 dark:border-yrugray-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              ส่งออก CSV
            </button>
          </div>
        </div>
      )}

      {/* When embedded: still expose the add + CSV buttons in a lightweight strip */}
      {embedded && (
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => setAdding(true)}
            className="px-4 py-2 bg-yrupink-600 hover:bg-yrupink-500 text-white text-[15px] font-semibold rounded-lg transition-colors flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            เพิ่มผู้ลงทะเบียน
          </button>
          <button
            onClick={handleExport}
            disabled={exporting || filtered.length === 0}
            className="px-4 py-2 bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 text-slate-800 dark:text-white text-[15px] font-semibold rounded-lg border border-slate-300 dark:border-yrugray-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            ส่งออก CSV
          </button>
        </div>
      )}

      {/* Stats — approval removed: everyone is auto-confirmed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          icon={<Users className="w-5 h-5 text-yrupink-400" />}
          label="ผู้ลงทะเบียนทั้งหมด"
          value={`${counts.total} / ${activity.seats}`}
          hint={`${Math.round((counts.total / activity.seats) * 100 || 0)}% ของที่นั่ง`}
        />
        <StatCard
          icon={<CheckCircle2 className="w-5 h-5 text-green-400" />}
          label="อนุมัติอัตโนมัติ"
          value={counts.total}
          hint="ผู้สมัครทุกคนได้รับการอนุมัติทันที"
        />
      </div>

      {/* Search + Filter */}
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-grow">
          <Search className="w-4 h-4 text-slate-400 dark:text-yrugray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหา ชื่อ, อีเมล, หน่วยงาน..."
            className={`${inputCls} pl-9`}
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            {loading ? (
              <>
                <Loader2 className="w-8 h-8 text-yrupink-500 animate-spin mx-auto mb-3" />
                <p className="text-slate-600 dark:text-yrugray-400 text-[15px]">กำลังโหลดรายชื่อ...</p>
              </>
            ) : loadError ? (
              <>
                <div className="w-14 h-14 bg-red-100 dark:bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-3">
                  <XCircle className="w-6 h-6 text-red-600 dark:text-red-400" />
                </div>
                <p className="text-slate-800 dark:text-yrugray-200 text-[15px] font-semibold mb-1">โหลดข้อมูลไม่สำเร็จ</p>
                <p className="text-sm text-slate-600 dark:text-yrugray-400 mb-4">{loadError.message}</p>
                <button onClick={reload} className="px-4 py-2 bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 text-[15px] font-medium rounded-lg">
                  ลองใหม่
                </button>
              </>
            ) : (
              <>
                <div className="w-14 h-14 bg-slate-100 dark:bg-yrugray-800 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Users className="w-6 h-6 text-slate-500 dark:text-yrugray-500" />
                </div>
                <p className="text-slate-700 dark:text-yrugray-300 text-[15px] font-medium mb-1">
                  {registrants.length === 0
                    ? 'ยังไม่มีผู้ลงทะเบียนในหลักสูตรนี้'
                    : 'ไม่พบผู้ลงทะเบียนที่ตรงกับเงื่อนไข'}
                </p>
                {registrants.length > 0 && searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="text-sm text-yrupink-600 dark:text-yrupink-400 hover:underline">
                    ล้างคำค้นหา
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <>
          {customFields.length > 0 && (
            <div className="px-6 py-3 border-b border-slate-200 dark:border-yrugray-800 flex items-center gap-2 flex-wrap">
              <span className="text-[13px] font-medium text-slate-600 dark:text-yrugray-400">คอลัมน์ที่แสดง:</span>
              {customFields.map((c) => {
                const on = !hiddenCols.has(c.key);
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => toggleCol(c.key)}
                    className={`px-2.5 py-1 rounded-full text-[13px] border transition-colors ${
                      on
                        ? 'bg-yrupink-600 text-white border-yrupink-500'
                        : 'bg-white dark:bg-yrugray-800 text-slate-500 dark:text-yrugray-500 border-slate-300 dark:border-yrugray-700 line-through'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-yrugray-900/50 border-b border-slate-200 dark:border-yrugray-800">
                <tr className="text-left text-[13px] font-semibold text-slate-700 dark:text-yrugray-300 uppercase tracking-wider">
                  <th className="px-6 py-4">ผู้ลงทะเบียน</th>
                  <th className="px-6 py-4">ติดต่อ</th>
                  {visibleCustom.map((c) => (
                    <th key={c.key} className="px-6 py-4 whitespace-nowrap">{c.label}</th>
                  ))}
                  <th className="px-6 py-4">วันที่สมัคร</th>
                  <th className="px-6 py-4">สถานะ</th>
                  <th className="px-6 py-4 text-right">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-yrugray-800">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-100/60 dark:hover:bg-yrugray-800/40 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-yrupink-500 to-yrupink-700 flex items-center justify-center text-white font-semibold text-sm shrink-0">
                          {r.fullName.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-slate-900 dark:text-white">{r.fullName}</p>
                          <p className="text-sm text-slate-600 dark:text-yrugray-400">{r.position || '-'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-[15px] text-slate-800 dark:text-yrugray-200 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-yrugray-500" />
                        {r.email}
                      </p>
                      <p className="text-sm text-slate-600 dark:text-yrugray-400 flex items-center gap-1.5 mt-0.5">
                        <Phone className="w-3 h-3 text-slate-500 dark:text-yrugray-500" />
                        {r.phone}
                      </p>
                    </td>
                    {visibleCustom.map((c) => (
                      <td key={c.key} className="px-6 py-4">
                        <p className="text-[15px] text-slate-800 dark:text-yrugray-200 line-clamp-1 max-w-[220px]">
                          {cellValue(r, c.key) || '-'}
                        </p>
                      </td>
                    ))}
                    <td className="px-6 py-4">
                      <p className="text-[15px] text-slate-800 dark:text-yrugray-200 tabular-nums">{r.registeredAt}</p>
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setEditing(r)}
                          title="แก้ไข"
                          className="p-2 text-slate-600 dark:text-yrugray-400 hover:text-yrupink-600 dark:hover:text-yrupink-400 hover:bg-yrupink-500/10 rounded-lg transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleting(r)}
                          title="ลบ"
                          className="p-2 text-slate-600 dark:text-yrugray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Add Modal */}
      {adding && (
        <AddRegistrantModal
          onClose={() => setAdding(false)}
          onSave={addRegistrant}
        />
      )}

      {/* Edit Modal */}
      {editing && (
        <EditRegistrantModal
          registrant={editing}
          onClose={() => setEditing(null)}
          onSave={updateRegistrant}
        />
      )}

      {/* Delete Confirm Modal */}
      {deleting && (
        <DeleteConfirmModal
          registrant={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={removeRegistrant}
        />
      )}
    </div>
  );
};

// ---- Sub components ----

const StatCard = ({ icon, label, value, hint }) => (
  <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-5">
    <div className="flex items-center justify-between mb-3">
      <div className="p-2 bg-slate-100 dark:bg-yrugray-800 rounded-lg">{icon}</div>
    </div>
    <p className="text-[15px] font-semibold text-slate-700 dark:text-yrugray-300 mb-1">{label}</p>
    <p className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">{value}</p>
    <p className="text-sm text-slate-600 dark:text-yrugray-400 mt-1">{hint}</p>
  </div>
);

const StatusBadge = ({ status }) => {
  const map = {
    รอตรวจสอบ: 'bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-500/10 dark:text-yellow-400 dark:border-yellow-500/30',
    อนุมัติ:   'bg-green-100 text-green-700 border-green-300 dark:bg-green-500/10 dark:text-green-400 dark:border-green-500/30',
    ปฏิเสธ:    'bg-red-100 text-red-700 border-red-300 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30',
  };
  const fallback = 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-gray-500/10 dark:text-gray-400 dark:border-gray-500/30';
  return (
    <span
      className={`px-2.5 py-1 text-[13px] font-semibold rounded-full border ${map[status] || fallback}`}
    >
      {status}
    </span>
  );
};

const ModalShell = ({ children, onClose, size = 'md' }) => {
  const sizeCls = size === 'lg' ? 'max-w-2xl' : 'max-w-md';
  // Portal to <body> to escape the AdminDashboard sticky-header stacking
  // context (same fix as ManageActivities modals).
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div onClick={onClose} className="absolute inset-0" />
      <div
        className={`relative my-8 bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl shadow-2xl w-full ${sizeCls} max-h-[90vh] overflow-hidden flex flex-col`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
};

const AddRegistrantModal = ({ onClose, onSave }) => {
  const [form, setForm] = useState({
    fullName: '', email: '', phone: '', organization: '', position: '', note: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');
  const change = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    const name = form.fullName.trim();
    const phone = form.phone.replace(/\D/g, '');
    if (!name) { setErr('กรุณากรอกชื่อ - นามสกุล'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setErr('กรุณากรอกอีเมลให้ถูกต้อง'); return; }
    if (phone.length !== 10) { setErr('เบอร์โทรต้องมี 10 หลัก'); return; }
    setSubmitting(true);
    try {
      await onSave(form);
    } catch {
      /* onSave shows a toast; keep modal open */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell onClose={onClose} size="lg">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-yrugray-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-yrupink-500 dark:text-yrupink-400" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">เพิ่มผู้ลงทะเบียน</h3>
        </div>
        <button onClick={onClose} className="text-slate-500 dark:text-yrugray-400 hover:text-slate-900 dark:hover:text-white p-1 rounded">
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={submit} className="overflow-y-auto flex-1">
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="ชื่อ - นามสกุล" icon={<User className="w-4 h-4" />} required className="md:col-span-2">
            <input value={form.fullName} onChange={(e) => change('fullName', e.target.value)} required className={inputCls} placeholder="เช่น สมชาย ใจดี" />
          </Field>
          <Field label="อีเมล" icon={<Mail className="w-4 h-4" />} required>
            <input type="email" value={form.email} onChange={(e) => change('email', e.target.value)} required className={inputCls} />
          </Field>
          <Field label="เบอร์โทร (10 หลัก)" icon={<Phone className="w-4 h-4" />} required>
            <input type="tel" inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => change('phone', e.target.value)} required className={inputCls} placeholder="08XXXXXXXX" />
          </Field>
          <Field label="หน่วยงาน / สถานศึกษา" icon={<Building2 className="w-4 h-4" />}>
            <input value={form.organization} onChange={(e) => change('organization', e.target.value)} className={inputCls} />
          </Field>
          <Field label="ตำแหน่ง" icon={<Briefcase className="w-4 h-4" />}>
            <input value={form.position} onChange={(e) => change('position', e.target.value)} className={inputCls} />
          </Field>
          <Field label="หมายเหตุ" icon={<MessageSquare className="w-4 h-4" />} className="md:col-span-2">
            <textarea value={form.note} onChange={(e) => change('note', e.target.value)} rows={2} className={`${inputCls} resize-none`} />
          </Field>
          {err && (
            <div className="md:col-span-2 flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-400">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-yrugray-800 flex items-center justify-end gap-2 bg-white dark:bg-yrugray-900/50 sticky bottom-0">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-[15px] font-medium text-slate-700 dark:text-yrugray-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-yrugray-800 transition-colors">
            ยกเลิก
          </button>
          <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-yrupink-600 hover:bg-yrupink-500 disabled:opacity-60 text-white text-[15px] font-semibold shadow-lg shadow-yrupink-500/20 transition-colors flex items-center gap-2">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            เพิ่มผู้ลงทะเบียน
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

const EditRegistrantModal = ({ registrant, onClose, onSave }) => {
  const [form, setForm] = useState(registrant);
  const change = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

  const submit = (e) => {
    e.preventDefault();
    onSave(form);
  };

  return (
    <ModalShell onClose={onClose} size="lg">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-yrugray-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Pencil className="w-5 h-5 text-yrupink-500 dark:text-yrupink-400" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">แก้ไขข้อมูลผู้ลงทะเบียน</h3>
        </div>
        <button onClick={onClose} className="text-slate-500 dark:text-yrugray-400 hover:text-slate-900 dark:hover:text-white p-1 rounded">
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={submit} className="overflow-y-auto flex-1">
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="ชื่อ - นามสกุล" icon={<User className="w-4 h-4" />} required className="md:col-span-2">
            <input
              value={form.fullName}
              onChange={(e) => change('fullName', e.target.value)}
              required
              className={inputCls}
            />
          </Field>

          <Field label="อีเมล" icon={<Mail className="w-4 h-4" />} required>
            <input
              type="email"
              value={form.email}
              onChange={(e) => change('email', e.target.value)}
              required
              className={inputCls}
            />
          </Field>

          <Field label="เบอร์โทร" icon={<Phone className="w-4 h-4" />} required>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => change('phone', e.target.value)}
              required
              className={inputCls}
            />
          </Field>

          <Field label="หน่วยงาน / สถานศึกษา" icon={<Building2 className="w-4 h-4" />}>
            <input
              value={form.organization || ''}
              onChange={(e) => change('organization', e.target.value)}
              className={inputCls}
            />
          </Field>

          <Field label="ตำแหน่ง" icon={<Briefcase className="w-4 h-4" />}>
            <input
              value={form.position || ''}
              onChange={(e) => change('position', e.target.value)}
              className={inputCls}
            />
          </Field>

          <Field label="สถานะ" className="md:col-span-2">
            <select
              value={form.status}
              onChange={(e) => change('status', e.target.value)}
              className={inputCls}
            >
              <option value="รอตรวจสอบ">รอตรวจสอบ</option>
              <option value="อนุมัติ">อนุมัติ</option>
              <option value="ปฏิเสธ">ปฏิเสธ</option>
            </select>
          </Field>

          <Field label="หมายเหตุ / ความคาดหวัง" icon={<MessageSquare className="w-4 h-4" />} className="md:col-span-2">
            <textarea
              value={form.note || ''}
              onChange={(e) => change('note', e.target.value)}
              rows={3}
              className={`${inputCls} resize-none`}
            />
          </Field>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-yrugray-800 flex items-center justify-end gap-2 bg-white dark:bg-yrugray-900/50 sticky bottom-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-[15px] font-medium text-slate-700 dark:text-yrugray-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-yrugray-800 transition-colors"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-lg bg-yrupink-600 hover:bg-yrupink-500 text-white text-[15px] font-semibold shadow-lg shadow-yrupink-500/20 transition-colors flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            บันทึกการแก้ไข
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

const DeleteConfirmModal = ({ registrant, onClose, onConfirm }) => (
  <ModalShell onClose={onClose}>
    <div className="p-6 text-center">
      <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-500/10 border border-red-300 dark:border-red-500/30 flex items-center justify-center mx-auto mb-4">
        <AlertTriangle className="w-7 h-7 text-red-600 dark:text-red-400" />
      </div>
      <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-1">ยืนยันการลบผู้ลงทะเบียน</h3>
      <p className="text-[15px] text-slate-700 dark:text-yrugray-300 mb-1">คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลของ</p>
      <p className="text-[15px] font-semibold text-slate-900 dark:text-white mb-4">"{registrant.fullName}"</p>
      <p className="text-sm text-slate-600 dark:text-yrugray-500 mb-6">การกระทำนี้ไม่สามารถย้อนกลับได้</p>
      <div className="flex items-center justify-center gap-2">
        <button
          onClick={onClose}
          className="px-5 py-2 rounded-lg text-[15px] font-medium text-slate-700 dark:text-yrugray-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-yrugray-800 transition-colors border border-slate-300 dark:border-yrugray-700"
        >
          ยกเลิก
        </button>
        <button
          onClick={onConfirm}
          className="px-5 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white text-[15px] font-semibold shadow-lg shadow-red-500/20 transition-colors flex items-center gap-2"
        >
          <Trash2 className="w-4 h-4" />
          ลบข้อมูล
        </button>
      </div>
    </div>
  </ModalShell>
);

const Field = ({ label, icon, required, className = '', children }) => (
  <div className={className}>
    <label className="text-[15px] font-medium text-slate-800 dark:text-yrugray-200 mb-1.5 flex items-center gap-1.5">
      {icon}
      {label}
      {required && <span className="text-yrupink-500 dark:text-yrupink-400">*</span>}
    </label>
    {children}
  </div>
);

export default ActivityRegistrants;
