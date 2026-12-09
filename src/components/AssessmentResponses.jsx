import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Users,
  ClipboardCheck,
  Eye,
  XCircle,
  Loader2,
  Award,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { assessmentsApi } from '../api';

// "จัดการแบบประเมิน" — who has submitted this activity's assessment, with their
// answers. Refreshes itself every 15 s (and on tab focus) like the registrants
// table, so new submissions show up without reloading the page.

const REFRESH_MS = 15000;

const inputCls =
  'w-full bg-white dark:bg-yrugray-800 border border-slate-300 dark:border-yrugray-700 text-[15px] rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-yrugray-500 focus:outline-none focus:border-yrupink-500 focus:ring-1 focus:ring-yrupink-500 transition-all';

const fmtDateTime = (d) =>
  d
    ? new Date(d).toLocaleString('th-TH', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok',
      })
    : '';

// Thai style: the prefix is written straight onto the first name (นายสมชาย ใจดี).
const fullNameOf = (r) =>
  `${r.prefix || ''}${r.first_name || ''} ${r.last_name || ''}`.trim();

// One answer → readable text. rating_matrix answers are handled by the modal.
const formatAnswer = (v) => {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.filter((x) => x != null && x !== '').join(', ');
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ');
  return String(v);
};

const AssessmentResponses = ({ activity }) => {
  const [assessment, setAssessment] = useState(null);   // the activity's assessment (or null)
  const [noAssessment, setNoAssessment] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);      // row awaiting delete confirmation
  const [notice, setNotice] = useState(null);

  // silent = background refresh: no spinner, keep what's on screen on failure.
  const load = async ({ silent = false } = {}) => {
    if (!silent) { setLoading(true); setLoadError(null); }
    try {
      const list = await assessmentsApi.listForActivity(activity.id);
      const current = (list || [])[0] || null; // same pick as the editor tab
      setAssessment(current);
      setNoAssessment(!current);
      setRows(current ? (await assessmentsApi.listResponses(current.id)) || [] : []);
      setLastSync(new Date());
      setLoadError(null);
    } catch (e) {
      if (!silent) setLoadError(e);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => { load(); }, [activity.id]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [activity.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      fullNameOf(r).toLowerCase().includes(q) ||
      (r.email || '').toLowerCase().includes(q) ||
      (r.phone || '').includes(q) ||
      (r.organization || '').toLowerCase().includes(q) ||
      (r.certificate_code || '').toLowerCase().includes(q)
    );
  }, [rows, query]);

  const registered = Number(activity?.registrants_count ?? activity?.raw?.total_registered) || 0;
  const done = rows.length;
  const pct = registered ? Math.round((done / registered) * 100) : null;
  const fields = assessment?.form_schema?.fields || [];

  if (loading) {
    return (
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-12 text-center">
        <Loader2 className="w-8 h-8 text-yrupink-500 animate-spin mx-auto mb-3" />
        <p className="text-slate-600 dark:text-yrugray-400 text-[15px]">กำลังโหลดรายชื่อผู้ทำแบบประเมิน...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-12 text-center">
        <XCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
        <p className="text-slate-800 dark:text-yrugray-200 text-[15px] font-semibold mb-1">โหลดข้อมูลไม่สำเร็จ</p>
        <p className="text-sm text-slate-600 dark:text-yrugray-400 mb-4">{loadError.message}</p>
        <button onClick={() => load()} className="px-4 py-2 bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 text-[15px] font-medium rounded-lg">
          ลองใหม่
        </button>
      </div>
    );
  }

  if (noAssessment) {
    return (
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-12 text-center">
        <ClipboardCheck className="w-8 h-8 text-slate-400 dark:text-yrugray-500 mx-auto mb-3" />
        <p className="text-slate-700 dark:text-yrugray-300 text-[15px] font-medium mb-1">หลักสูตรนี้ยังไม่มีแบบประเมิน</p>
        <p className="text-sm text-slate-600 dark:text-yrugray-400">
          สร้างและบันทึกแบบประเมินในแท็บ “รายละเอียดแบบสอบถามความพึงพอใจ” ก่อน แล้วรายชื่อผู้ทำจะแสดงที่นี่
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-yrupink-500/10 flex items-center justify-center">
            <ClipboardCheck className="w-5 h-5 text-yrupink-500" />
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-yrugray-400">ทำแบบประเมินแล้ว</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {done}{registered ? <span className="text-base font-semibold text-slate-500 dark:text-yrugray-400"> / {registered} คน</span> : ' คน'}
            </p>
            {pct != null && <p className="text-[13px] text-slate-500 dark:text-yrugray-400">{pct}% ของผู้ลงทะเบียน</p>}
          </div>
        </div>
        <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-green-500/10 flex items-center justify-center">
            <Award className="w-5 h-5 text-green-500" />
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-yrugray-400">ได้รับเกียรติบัตรแล้ว</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {rows.filter((r) => r.certificate_code).length} คน
            </p>
            <p className="text-[13px] text-slate-500 dark:text-yrugray-400 line-clamp-1">{assessment?.title}</p>
          </div>
        </div>
      </div>

      {notice && (
        <div className="bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 text-green-800 dark:text-green-300 rounded-xl px-4 py-3 text-[15px] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="shrink-0 hover:opacity-70">
            <XCircle className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Search + live indicator */}
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-grow">
          <Search className="w-4 h-4 text-slate-400 dark:text-yrugray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหา ชื่อ, เบอร์โทร, อีเมล, หน่วยงาน, เลขเกียรติบัตร..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex items-center gap-2 text-[13px] text-slate-500 dark:text-yrugray-400 whitespace-nowrap">
          <span className="relative flex w-2 h-2">
            <span className="absolute inline-flex w-full h-full rounded-full bg-green-400 opacity-75 animate-ping" />
            <span className="relative inline-flex w-2 h-2 rounded-full bg-green-500" />
          </span>
          อัปเดตอัตโนมัติ
          {lastSync && <> · ล่าสุด {lastSync.toLocaleTimeString('th-TH', { hour12: false })}</>}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-8 h-8 text-slate-400 dark:text-yrugray-500 mx-auto mb-3" />
            <p className="text-slate-700 dark:text-yrugray-300 text-[15px] font-medium mb-1">
              {rows.length === 0 ? 'ยังไม่มีผู้ทำแบบประเมิน' : 'ไม่พบรายชื่อที่ตรงกับคำค้นหา'}
            </p>
            {rows.length > 0 && query && (
              <button onClick={() => setQuery('')} className="text-sm text-yrupink-600 dark:text-yrupink-400 hover:underline">
                ล้างคำค้นหา
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-yrugray-900/50 border-b border-slate-200 dark:border-yrugray-800">
                <tr className="text-left text-[13px] font-semibold text-slate-700 dark:text-yrugray-300 tracking-wider">
                  <th className="px-4 py-4 w-12 text-center">#</th>
                  <th className="px-4 py-4 whitespace-nowrap">ชื่อ - นามสกุล</th>
                  <th className="px-4 py-4 whitespace-nowrap">หน่วยงาน</th>
                  <th className="px-4 py-4 whitespace-nowrap">เบอร์โทร</th>
                  <th className="px-4 py-4 whitespace-nowrap">ส่งแบบประเมินเมื่อ</th>
                  <th className="px-4 py-4 whitespace-nowrap">เลขเกียรติบัตร</th>
                  <th className="px-4 py-4 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-yrugray-800">
                {filtered.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-100/60 dark:hover:bg-yrugray-800/40 transition-colors">
                    <td className="px-4 py-3 text-center text-sm text-slate-500 dark:text-yrugray-400 tabular-nums">{i + 1}</td>
                    <td className="px-4 py-3">
                      <p className="text-[15px] font-semibold text-slate-900 dark:text-white whitespace-nowrap">{fullNameOf(r) || '-'}</p>
                      {r.team_name && <p className="text-[13px] text-slate-500 dark:text-yrugray-400">ทีม {r.team_name}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[15px] text-slate-800 dark:text-yrugray-200 line-clamp-2 max-w-[260px]">{r.organization || '-'}</p>
                    </td>
                    <td className="px-4 py-3 text-[15px] text-slate-800 dark:text-yrugray-200 tabular-nums whitespace-nowrap">{r.phone || '-'}</td>
                    <td className="px-4 py-3 text-[15px] text-slate-800 dark:text-yrugray-200 tabular-nums whitespace-nowrap">{fmtDateTime(r.submitted_at)}</td>
                    <td className="px-4 py-3 text-[15px] whitespace-nowrap">
                      {r.certificate_code
                        ? <span className="text-green-700 dark:text-green-400 font-medium">{r.certificate_code}</span>
                        : <span className="text-slate-400 dark:text-yrugray-500">-</span>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => setViewing(r)}
                        className="px-3 py-1.5 text-sm font-medium text-yrupink-600 dark:text-yrupink-400 hover:bg-yrupink-500/10 rounded-lg transition-colors inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-4 h-4" />
                        ดูคำตอบ
                      </button>
                      <button
                        onClick={() => setDeleting(r)}
                        title="ลบข้อมูลแบบประเมินของคนนี้"
                        className="ml-1 px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4" />
                        ลบ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {viewing && <AnswersModal response={viewing} fields={fields} onClose={() => setViewing(null)} />}
      {deleting && (
        <DeleteModal
          response={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={async (withCertificate) => {
            const res = await assessmentsApi.deleteResponse(assessment.id, deleting.id, { withCertificate });
            setRows((prev) => prev.filter((x) => x.id !== deleting.id));
            setNotice(
              `ลบข้อมูลแบบประเมินของ ${fullNameOf(deleting)} แล้ว` +
              (res?.certificate_deleted ? ' พร้อมเกียรติบัตร' : ''),
            );
            setDeleting(null);
            load({ silent: true });
          }}
        />
      )}
    </div>
  );
};

// Confirm deleting one person's response. The certificate is kept unless the
// admin ticks the box; either way the person can submit the assessment again.
const DeleteModal = ({ response, onClose, onConfirm }) => {
  const [withCertificate, setWithCertificate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(withCertificate);
    } catch (e) {
      setError(e?.message || 'ลบไม่สำเร็จ');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div onClick={() => !busy && onClose()} className="absolute inset-0" />
      <div className="relative bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-500" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">ลบข้อมูลแบบประเมิน?</h3>
            <p className="text-[15px] text-slate-700 dark:text-yrugray-300 mt-1">
              คำตอบของ <span className="font-semibold">{fullNameOf(response) || '-'}</span> จะถูกลบถาวร กู้คืนไม่ได้
              และคนนี้จะทำแบบประเมินใหม่ได้อีกครั้ง
            </p>
          </div>
        </div>

        {response.certificate_code && (
          <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-yrugray-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-yrugray-800/50">
            <input
              type="checkbox"
              checked={withCertificate}
              onChange={(e) => setWithCertificate(e.target.checked)}
              disabled={busy}
              className="mt-1 w-4 h-4 accent-red-600"
            />
            <span className="text-[15px] text-slate-800 dark:text-yrugray-200">
              ลบเกียรติบัตร <span className="font-semibold">{response.certificate_code}</span> ด้วย
              <span className="block text-[13px] text-slate-500 dark:text-yrugray-400">
                ถ้าไม่ติ๊ก เกียรติบัตรเดิมยังใช้ได้ ถ้าลบ เลขนี้จะไม่ถูกนำกลับมาใช้ และถ้าทำแบบประเมินใหม่จะได้เลขใหม่
              </span>
            </span>
          </label>
        )}

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-[15px] font-medium rounded-lg bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            onClick={confirm}
            disabled={busy}
            className="px-4 py-2 text-[15px] font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white inline-flex items-center gap-2 disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            ลบข้อมูล
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

// Read-only view of one person's answers, in the assessment's question order.
const AnswersModal = ({ response, fields, onClose }) => {
  const data = response.response_data || {};
  const known = new Set(fields.map((f) => String(f.id)));
  // Answers to questions no longer on the form (edited/removed later).
  const orphan = Object.keys(data).filter((k) => !known.has(k));

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div onClick={onClose} className="absolute inset-0" />
      <div className="relative my-8 bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-yrugray-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{fullNameOf(response)}</h3>
            <p className="text-sm text-slate-600 dark:text-yrugray-400">
              ส่งเมื่อ {fmtDateTime(response.submitted_at)}
              {response.certificate_code && <> · เกียรติบัตร {response.certificate_code}</>}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 dark:text-yrugray-400 hover:text-slate-900 dark:hover:text-white p-1 rounded shrink-0">
            <XCircle className="w-6 h-6" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">
          {fields.map((f, idx) => {
            const v = data[f.id];
            return (
              <div key={f.id} className="space-y-1.5">
                <p className="text-[15px] font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {f.label}
                </p>
                {f.type === 'rating_matrix' ? (
                  <div className="rounded-lg border border-slate-200 dark:border-yrugray-800 divide-y divide-slate-200 dark:divide-yrugray-800">
                    {(f.options || []).map((row, i) => (
                      <div key={i} className="px-3 py-2 flex items-center justify-between gap-3 text-[15px]">
                        <span className="text-slate-700 dark:text-yrugray-300">{row}</span>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                          {v && v[i] != null ? `${v[i]} / ${f.scaleMax || 5}` : '-'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[15px] text-slate-700 dark:text-yrugray-300 whitespace-pre-wrap break-words">
                    {formatAnswer(v) || <span className="text-slate-400 dark:text-yrugray-500">ไม่ได้ตอบ</span>}
                  </p>
                )}
              </div>
            );
          })}
          {orphan.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-yrugray-800 space-y-2">
              <p className="text-sm font-semibold text-slate-600 dark:text-yrugray-400">
                คำตอบของคำถามที่ถูกแก้ไขหรือลบออกจากแบบประเมินแล้ว
              </p>
              {orphan.map((k) => (
                <p key={k} className="text-[15px] text-slate-700 dark:text-yrugray-300 break-words">{formatAnswer(data[k]) || '-'}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default AssessmentResponses;
