import React, { useState, useEffect } from 'react';
import {
  ClipboardCheck,
  Award,
  Save,
  Pencil,
  BookOpen,
  FileSignature,
  Eye,
  Palette,
  Type as TypeIcon,
  Loader2,
  XCircle,
  Users,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import DynamicFormBuilder from '../components/DynamicFormBuilder';
import AssessmentResponses from '../components/AssessmentResponses';
import { choiceSettings, otherToOption } from '../components/ChoiceFields';
import CertificateEditor, { DEFAULT_ELEMENTS } from '../components/CertificateEditor';
import { ScaledCert, SAMPLE_SUBSTITUTIONS } from '../components/CertificateRenderer';
import { activitiesApi, assessmentsApi, certificatesApi, ApiError } from '../api';
import { errorMessage } from '../utils/errorMessage';

const adminInputCls =
  'w-full bg-white dark:bg-yrugray-800 border border-slate-300 dark:border-yrugray-700 text-[15px] rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-yrugray-500 focus:outline-none focus:border-yrupink-500 focus:ring-1 focus:ring-yrupink-500 transition-all';

const CERT_TEMPLATES = [
  { value: 'classic', label: 'Classic (ทางการ)', accent: 'from-yellow-500/30 to-yellow-700/20' },
  { value: 'modern', label: 'Modern (สมัยใหม่)', accent: 'from-yrupink-500/30 to-yrupink-700/20' },
  { value: 'minimal', label: 'Minimal (เรียบง่าย)', accent: 'from-gray-400/20 to-gray-600/10' },
];

/**
 * Props:
 *   activity?  → the pre-selected activity when embedded inside
 *               ManageActivities detail panel. When provided:
 *               - activity picker is hidden and locked to that activity
 *               - top header/save button strip is hidden (parent owns it)
 *   embedded?  → true when rendered inside another page. Hides the header.
 */
// Extract CERT_CONFIG json from an assessment description tail.
// Returns { desc, cfg } where cfg may be null if nothing is embedded.
const parseCertConfig = (raw) => {
  const str = raw || '';
  const m = str.match(/<!--\s*CERT_CONFIG:([\s\S]*?)-->/);
  if (!m) return { desc: str.trim(), cfg: null };
  const cleanDesc = str.replace(m[0], '').trim();
  try {
    return { desc: cleanDesc, cfg: JSON.parse(m[1].trim()) };
  } catch {
    return { desc: cleanDesc, cfg: null };
  }
};

const CreateAssessment = ({ activity: presetActivity, embedded = false }) => {
  const [activityOptions, setActivityOptions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedOk, setSavedOk] = useState(false);
  // When editing an activity that already has an assessment, we remember
  // the row id so the Save button PATCHes it instead of creating a new row.
  const [existingAssessmentId, setExistingAssessmentId] = useState(null);
  const [loadingExisting, setLoadingExisting] = useState(!!presetActivity);
  const [showPreview, setShowPreview] = useState(false);
  // Embedded sub-tab: 'form' = edit the assessment, 'responses' = จัดการแบบประเมิน
  const [view, setView] = useState('form');

  // Only load the activity dropdown when NOT pre-bound to a specific activity.
  useEffect(() => {
    if (presetActivity) return;
    let cancelled = false;
    activitiesApi.list()
      .then((rows) => { if (!cancelled) setActivityOptions(rows || []); })
      .catch(() => { if (!cancelled) setActivityOptions([]); });
    return () => { cancelled = true; };
  }, [presetActivity]);

  const [meta, setMeta] = useState({
    title: presetActivity ? `แบบสอบถามความพึงพอใจ — ${presetActivity.title}` : '',
    activityId: presetActivity ? String(presetActivity.id) : '',
    description: '',
    allowEdit: true,    // อนุญาตให้แก้ไขคำตอบภายหลัง
    publish:   true,    // is_published — ปุ่ม "เปิดให้ทำแบบประเมิน" ในหน้ากิจกรรม public
  });

  const [questions, setQuestions] = useState([]);

  const [cert, setCert] = useState({
    enabled: true,
    name: 'ใบรับรองการอบรม AI Center YRU',
    template: 'classic',
    signerName: '',
    signerPosition: '',
    backgroundImage: '',
    backgroundName: '',
    signatureImage: '',
    signatureName: '',
    elements: DEFAULT_ELEMENTS(),
  });

  // When embedded, pre-fill the form from the activity's existing assessment
  // (if any) so uploads like the certificate background don't disappear on
  // refresh and admins see what they saved last time.
  useEffect(() => {
    if (!presetActivity?.id) return;
    let cancelled = false;
    setLoadingExisting(true);
    assessmentsApi.listForActivity(presetActivity.id)
      .then((rows) => {
        if (cancelled) return;
        const existing = (rows || [])[0]; // pick most recent / only one
        if (!existing) return;             // nothing yet — leave form at defaults

        const { desc, cfg } = parseCertConfig(existing.description);
        setExistingAssessmentId(existing.id);
        setMeta((prev) => ({
          ...prev,
          title: existing.title || prev.title,
          description: desc,
          publish: existing.is_published !== 0 && existing.is_published !== false,
        }));
        // Rebuild questions from form_schema.fields
        const fields = existing.form_schema?.fields || [];
        setQuestions(fields.map(otherToOption).map((f) => ({
          id: f.id,
          type: f.type,
          question: f.label,
          options: f.options || [],
          required: !!f.required,
          ...(f.scaleMax ? { scaleMax: f.scaleMax } : {}),
          ...choiceSettings(f),
        })));
        // Rebuild cert config
        if (cfg) {
          setCert((prev) => ({
            ...prev,
            enabled: true,
            name:          cfg.name          ?? prev.name,
            template:      cfg.template      ?? prev.template,
            signerName:    cfg.signerName    ?? prev.signerName,
            signerPosition: cfg.signerPosition ?? prev.signerPosition,
            backgroundImage: cfg.backgroundImageUrl ?? '',
            signatureImage:  cfg.signatureImageUrl  ?? '',
            elements:      Array.isArray(cfg.elements) && cfg.elements.length
                           ? cfg.elements
                           : prev.elements,
          }));
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingExisting(false); });
    return () => { cancelled = true; };
  }, [presetActivity?.id]);

  const changeMeta = (name, value) => setMeta((prev) => ({ ...prev, [name]: value }));
  const changeCert = (name, value) => setCert((prev) => ({ ...prev, [name]: value }));

  const handleSave = async () => {
    setSaveError('');
    if (!meta.title.trim() || !meta.activityId) {
      setSaveError('กรุณากรอกชื่อแบบสอบถามและเลือกหลักสูตร');
      return;
    }
    if (questions.length === 0) {
      setSaveError('กรุณาสร้างอย่างน้อย 1 คำถาม');
      return;
    }
    setSaving(true);
    try {
      // Adapt frontend { id, type, question, options, required } → API form_schema
      const form_schema = {
        fields: questions.map((q) => ({
          id: String(q.id),
          type: q.type,
          label: q.question,
          required: !!q.required,
          options: q.options?.length ? q.options : undefined,
          // rating_matrix: persist the numeric scale (rows live in `options`)
          scaleMax: q.type === 'rating_matrix' ? (q.scaleMax ?? 5) : undefined,
          ...choiceSettings(q),
        })),
      };
      // Store cert config as JSON in the description tail so it survives a round
      // trip until the API grows a dedicated `certificate_config` column.
      const description = cert.enabled
        ? `${meta.description || ''}\n\n<!-- CERT_CONFIG:${JSON.stringify({
            name: cert.name,
            template: cert.template,
            signerName: cert.signerName,
            signerPosition: cert.signerPosition,
            backgroundImageUrl: cert.backgroundImage || null,
            signatureImageUrl: cert.signatureImage || null,
            elements: cert.elements,
          })} -->`
        : meta.description;

      if (existingAssessmentId) {
        // Patch existing assessment (keeps the same id, same slug on cert etc.)
        await assessmentsApi.update(existingAssessmentId, {
          title: meta.title.trim(),
          description: description || undefined,
          form_schema,
          is_published: meta.publish,
        });
      } else {
        const created = await assessmentsApi.create(Number(meta.activityId), {
          title: meta.title.trim(),
          description: description || undefined,
          type: 'satisfaction',
          form_schema,
          is_published: meta.publish,
        });
        // Remember the new id so a second Save in this session PATCHes
        // instead of creating a duplicate row.
        if (created?.id) setExistingAssessmentId(created.id);
      }
      setSavedOk(true);
      // In standalone mode: reset for another one. In embedded mode: keep
      // the form filled so the admin can tweak + save again.
      if (!embedded) {
        setQuestions([]);
        setMeta({ ...meta, title: '' });
      }
      setTimeout(() => setSavedOk(false), 4000);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NOT_FOUND') {
        setSaveError('ไม่พบหลักสูตรที่เลือก อาจถูกลบไปแล้ว');
      } else {
        setSaveError(err?.message || 'บันทึกไม่สำเร็จ');
      }
    } finally {
      setSaving(false);
    }
  };

  const selectedTemplate = CERT_TEMPLATES.find((t) => t.value === cert.template);

  return (
    <div className="space-y-6 pb-28">
      {/* Header — hidden when embedded (parent owns save/back UI) */}
      {!embedded && (
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-[22px] md:text-2xl font-bold text-slate-900 dark:text-white leading-tight">สร้างแบบฟอร์มประเมินและออกใบรับรอง</h2>
            <p className="text-sm text-slate-600 dark:text-yrugray-400 mt-1">
              ออกแบบแบบสอบถามความพึงพอใจสำหรับผู้เข้าอบรม พร้อมตั้งค่าใบรับรองที่จะออกให้อัตโนมัติเมื่อผู้เข้าอบรมส่งแบบสอบถาม
            </p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 bg-yrupink-600 hover:bg-yrupink-500 disabled:opacity-60 text-white text-[15px] font-semibold rounded-lg shadow-lg shadow-yrupink-500/20 transition-colors flex items-center gap-2"
          >
            {saving
              ? <><Loader2 className="w-4 h-4 animate-spin" /> กำลังบันทึก...</>
              : <><Save className="w-4 h-4" /> บันทึกแบบสอบถาม</>}
          </button>
        </div>
      )}

      {/* Sub-tabs (embedded in a course): edit the form | see who submitted it */}
      {presetActivity && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-yrugray-800/60 border border-slate-200 dark:border-yrugray-800 rounded-xl w-fit max-w-full overflow-x-auto">
          {[
            { key: 'form', label: 'รายละเอียดแบบสอบถามความพึงพอใจ', icon: <ClipboardCheck className="w-4 h-4" /> },
            { key: 'responses', label: 'จัดการแบบประเมิน', icon: <Users className="w-4 h-4" /> },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setView(t.key)}
              className={`px-4 py-2 rounded-lg text-[15px] font-semibold whitespace-nowrap flex items-center gap-2 transition-colors ${
                view === t.key
                  ? 'bg-white dark:bg-yrugray-900 text-yrupink-600 dark:text-yrupink-400 shadow-sm'
                  : 'text-slate-600 dark:text-yrugray-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      )}

      {presetActivity && view === 'responses' && <AssessmentResponses activity={presetActivity} />}

      {/* The editor stays mounted (just hidden) so unsaved edits survive a tab switch */}
      <div className={view === 'responses' ? 'hidden' : 'space-y-6'}>
      {saveError && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-400">
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}
      {savedOk && (
        <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/30 text-sm text-green-700 dark:text-green-400">
          ✓ บันทึกแบบสอบถามความพึงพอใจเรียบร้อยแล้ว
        </div>
      )}

      {/* Section: รายละเอียดแบบสอบถาม */}
      <section className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-yrugray-800 flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-yrupink-500 dark:text-yrupink-400" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">รายละเอียดแบบสอบถามความพึงพอใจ</h3>
        </div>
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <AdminField label="ชื่อแบบสอบถาม" required className="md:col-span-2">
            <input
              value={meta.title}
              onChange={(e) => changeMeta('title', e.target.value)}
              placeholder="เช่น แบบสอบถามความพึงพอใจ Prompt Engineering ขั้นสูง"
              className={adminInputCls}
            />
          </AdminField>

          <AdminField label="ผูกกับหลักสูตร" icon={<BookOpen className="w-4 h-4" />} required>
            {presetActivity ? (
              <div className="h-[42px] px-3.5 flex items-center rounded-lg bg-slate-100 dark:bg-yrugray-800 border border-slate-300 dark:border-yrugray-700 text-[15px] text-slate-800 dark:text-yrugray-200 line-clamp-1">
                {presetActivity.title}
              </div>
            ) : (
              <select
                value={meta.activityId}
                onChange={(e) => changeMeta('activityId', e.target.value)}
                className={adminInputCls}
              >
                <option value="">— เลือกหลักสูตร —</option>
                {activityOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            )}
          </AdminField>

          <AdminField label="แก้ไขคำตอบภายหลัง" icon={<Pencil className="w-4 h-4" />}>
            <label className="flex items-center gap-3 h-[42px] px-3 rounded-lg bg-white dark:bg-yrugray-800 border border-slate-300 dark:border-yrugray-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={meta.allowEdit}
                onChange={(e) => changeMeta('allowEdit', e.target.checked)}
                className="w-4 h-4 accent-yrupink-500"
              />
              <span className="text-[15px] text-slate-800 dark:text-yrugray-200">
                {meta.allowEdit ? 'อนุญาตให้แก้ไขคำตอบภายหลังได้' : 'ส่งได้ครั้งเดียว แก้ไขไม่ได้'}
              </span>
            </label>
          </AdminField>

          {/* Publish toggle — controls whether the "ทำแบบประเมิน..." button
              shows up on the public activity page. Save resends this. */}
          <AdminField label="เปิดให้ทำแบบประเมินเพื่อรับใบประกาศนียบัตร" className="md:col-span-2">
            <label className={`flex items-center gap-3 h-[52px] px-4 rounded-lg cursor-pointer select-none border transition-colors ${
              meta.publish
                ? 'bg-green-50 dark:bg-green-500/10 border-green-300 dark:border-green-500/40'
                : 'bg-white dark:bg-yrugray-800 border-slate-300 dark:border-yrugray-700'
            }`}>
              <input
                type="checkbox"
                checked={meta.publish}
                onChange={(e) => changeMeta('publish', e.target.checked)}
                className="w-5 h-5 accent-yrupink-500"
              />
              <div className="flex-1">
                <p className={`text-[15px] font-semibold ${meta.publish ? 'text-green-700 dark:text-green-400' : 'text-slate-700 dark:text-yrugray-300'}`}>
                  {meta.publish ? '✓ เปิดใช้งาน — ผู้เข้าร่วมเห็นปุ่มทำแบบประเมินในหน้ากิจกรรม' : 'ปิดใช้งาน — ปุ่มจะยังไม่ปรากฏบนหน้ากิจกรรม'}
                </p>
                <p className="text-sm text-slate-600 dark:text-yrugray-400 mt-0.5">
                  บันทึกเพื่อยืนยันสถานะนี้ทั้งเปิดและปิด
                </p>
              </div>
            </label>
          </AdminField>

          <AdminField label="คำอธิบาย / คำแนะนำ" className="md:col-span-2">
            <textarea
              value={meta.description}
              onChange={(e) => changeMeta('description', e.target.value)}
              rows={3}
              placeholder="เช่น ขอความอนุเคราะห์ให้ท่านตอบแบบสอบถามเพื่อนำไปพัฒนาการจัดหลักสูตรครั้งต่อไป..."
              className={`${adminInputCls} resize-none`}
            />
          </AdminField>
        </div>
      </section>

      {/* Section: Dynamic Form Builder (shared) */}
      <DynamicFormBuilder
        questions={questions}
        onChange={setQuestions}
        floatingAdd
        floatingAddSide="right"
        title="คำถามในแบบสอบถาม (Dynamic Form)"
        description="ออกแบบคำถามที่ต้องการให้ผู้เข้าอบรมตอบ — รองรับหลายประเภท รวมตารางให้คะแนน (Rating matrix)"
        emptyText='ยังไม่มีคำถาม — กดปุ่ม "สร้างคำถาม" เพื่อเริ่มต้น'
      />


      {/* Section: ใบรับรอง */}
      <section className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-yrugray-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-yrupink-500 dark:text-yrupink-400" />
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">การออกใบรับรอง</h3>
              <p className="text-sm text-slate-600 dark:text-yrugray-400 mt-0.5">
                ใบรับรองจะถูกออกให้ผู้เข้าอบรมโดยอัตโนมัติเมื่อส่งแบบสอบถามเรียบร้อยแล้ว
              </p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-[15px] text-slate-800 dark:text-yrugray-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cert.enabled}
              onChange={(e) => changeCert('enabled', e.target.checked)}
              className="w-4 h-4 accent-yrupink-500"
            />
            เปิดใช้งาน
          </label>
        </div>

        {cert.enabled && (
          <div className="p-6 space-y-6" id="cert-config-body">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <AdminField label="ชื่อใบรับรอง" icon={<TypeIcon className="w-4 h-4" />} className="md:col-span-2">
                <input
                  value={cert.name}
                  onChange={(e) => changeCert('name', e.target.value)}
                  className={adminInputCls}
                />
              </AdminField>

              <AdminField label="ผู้ลงนาม" icon={<FileSignature className="w-4 h-4" />}>
                <input
                  value={cert.signerName}
                  onChange={(e) => changeCert('signerName', e.target.value)}
                  placeholder="เช่น ดร. สมชาย"
                  className={adminInputCls}
                />
              </AdminField>

              <AdminField label="ตำแหน่งผู้ลงนาม">
                <input
                  value={cert.signerPosition}
                  onChange={(e) => changeCert('signerPosition', e.target.value)}
                  placeholder="เช่น ผู้อำนวยการศูนย์ AI"
                  className={adminInputCls}
                />
              </AdminField>
            </div>

            {/* เลขเริ่มของใบรับรอง (เลขรันต่อปีที่ออกใบ ทั้งศูนย์) */}
            <CertNumberStart />

            {/* Template picker */}
            <div>
              <label className="text-[15px] font-medium text-slate-800 dark:text-yrugray-200 mb-2 flex items-center gap-1.5">
                <Palette className="w-4 h-4" />
                เทมเพลตใบรับรอง (ใช้เป็น gradient พื้นหลังเมื่อยังไม่ได้อัปโหลดรูป)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {CERT_TEMPLATES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => changeCert('template', t.value)}
                    className={`text-left rounded-xl border transition-all overflow-hidden ${
                      cert.template === t.value
                        ? 'border-yrupink-500 ring-2 ring-yrupink-500/30'
                        : 'border-slate-300 dark:border-yrugray-700 hover:border-yrupink-500/50'
                    }`}
                  >
                    <div className={`aspect-[4/3] bg-gradient-to-br ${t.accent} flex items-center justify-center relative`}>
                      <Award className="w-10 h-10 text-slate-900/60 dark:text-white/60" />
                      <div className="absolute bottom-2 left-2 right-2 h-1 bg-white/30 rounded-full" />
                    </div>
                    <div className="px-3 py-2 bg-slate-50 dark:bg-yrugray-800/70 text-[15px] font-medium text-slate-800 dark:text-white">{t.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive certificate editor */}
            <div>
              <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
                <label className="text-[15px] font-medium text-slate-800 dark:text-yrugray-200 flex items-center gap-1.5">
                  <Eye className="w-4 h-4" />
                  ดีไซน์ใบรับรอง (แก้ไข / เลื่อน / ปรับขนาด / เพิ่ม / ลบได้)
                </label>
                <button
                  type="button"
                  onClick={() => setShowPreview(true)}
                  className="px-4 py-2 bg-slate-100 dark:bg-yrugray-800 hover:bg-slate-200 dark:hover:bg-yrugray-700 border border-slate-300 dark:border-yrugray-700 text-slate-800 dark:text-white text-[15px] font-semibold rounded-lg transition-colors flex items-center gap-2"
                >
                  <Eye className="w-4 h-4" />
                  ดูตัวอย่างใบจริง
                </button>
              </div>
              <CertificateEditor cert={cert} onChange={setCert} template={selectedTemplate} />
            </div>
          </div>
        )}
      </section>

      {/* Bottom save button — always visible so admins don't scroll back up */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-3 bg-yrupink-600 hover:bg-yrupink-500 disabled:opacity-60 text-white text-[15px] font-semibold rounded-lg shadow-lg shadow-yrupink-500/20 transition-colors flex items-center gap-2"
        >
          {saving
            ? <><Loader2 className="w-4 h-4 animate-spin" /> กำลังบันทึก...</>
            : <><Save className="w-4 h-4" /> บันทึกแบบสอบถาม + ใบรับรอง</>}
        </button>
      </div>

      </div>

      {/* Preview — renders the cert exactly like the real one, with sample data */}
      {showPreview && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div onClick={() => setShowPreview(false)} className="absolute inset-0" />
          <div className="relative w-full max-w-5xl bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-yrugray-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-yrupink-500" />
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">ตัวอย่างใบรับรอง (ข้อมูลตัวอย่าง)</h3>
              </div>
              <button onClick={() => setShowPreview(false)} className="text-slate-500 dark:text-yrugray-400 hover:text-slate-900 dark:hover:text-white p-1 rounded">
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="p-5 bg-slate-100 dark:bg-yrugray-950 max-h-[80vh] overflow-y-auto">
              <ScaledCert cert={cert} substitutions={SAMPLE_SUBSTITUTIONS} />
              <p className="text-xs text-slate-500 dark:text-yrugray-400 mt-3 text-center">
                * ชื่อ / หลักสูตร / เลขที่ใบรับรอง เป็นข้อมูลตัวอย่าง — ใบจริงจะแทนค่าของผู้เข้าอบรมตอนออกใบ
              </p>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

// ---- Sub components ----

// Set the STARTING running number for a year's certificate codes
// (ควท.มรย.{ปี}/03/{run}). The year here is the ISSUE year (ปีที่ออกใบ): the
// counter is shared across the whole centre per Buddhist year, so changing it
// affects every certificate issued in that year. Default to the current year;
// the admin can switch to next year to pre-set its starting number.
const CertNumberStart = () => {
  const thisYear = new Date().getFullYear() + 543; // issue year in พ.ศ.
  const [year, setYear] = useState(thisYear);
  const [info, setInfo] = useState(null);      // { last_no, next_no }
  const [startNo, setStartNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);        // { type:'ok'|'err', text }

  useEffect(() => {
    let cancelled = false;
    setMsg(null); setInfo(null);
    certificatesApi.getCounter(year)
      .then((d) => { if (!cancelled) { setInfo(d); setStartNo(String(d.next_no)); } })
      .catch(() => { if (!cancelled) setInfo(null); });
    return () => { cancelled = true; };
  }, [year]);

  const save = async () => {
    const n = Number(startNo);
    if (!Number.isInteger(n) || n < 1) { setMsg({ type: 'err', text: 'เลขเริ่มต้องเป็นจำนวนเต็มตั้งแต่ 1' }); return; }
    setSaving(true);
    setMsg(null);
    try {
      const d = await certificatesApi.setCounterStart(year, n);
      setInfo(d); setStartNo(String(d.next_no));
      setMsg({ type: 'ok', text: `ตั้งแล้ว — ใบถัดไปที่ออกในปี ${year} จะเริ่มที่เลข ${d.next_no}` });
    } catch (e) {
      setMsg({ type: 'err', text: errorMessage(e, 'ตั้งเลขเริ่มไม่สำเร็จ') });
    } finally { setSaving(false); }
  };

  return (
    <div className="p-4 rounded-xl bg-slate-50 dark:bg-yrugray-800/40 border border-slate-200 dark:border-yrugray-800 space-y-2.5">
      <p className="text-[15px] font-medium text-slate-800 dark:text-yrugray-200 flex items-center gap-1.5">
        <FileSignature className="w-4 h-4 text-yrupink-500" /> เลขเริ่มใบรับรอง — ตามปีที่ออกใบ (พ.ศ.)
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        <label className="text-sm text-slate-600 dark:text-yrugray-400">ปี พ.ศ.</label>
        <input
          type="number"
          min={thisYear}
          max={thisYear + 1}
          value={year}
          onChange={(e) => setYear(Math.min(thisYear + 1, Math.max(thisYear, Number(e.target.value) || thisYear)))}
          className={`${adminInputCls} w-28`}
        />
        <span className="text-sm text-slate-500 dark:text-yrugray-400">(ปัจจุบัน {thisYear} — ตั้งล่วงหน้าปีหน้าได้)</span>
      </div>
      <p className="text-sm text-slate-500 dark:text-yrugray-400">
        {info
          ? `ปี ${year}: ออกไปแล้วถึงเลข ${info.last_no} — ใบถัดไปจะเป็นเลข ${info.next_no}`
          : 'กำลังโหลด...'}
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="number"
          min={1}
          value={startNo}
          onChange={(e) => setStartNo(e.target.value)}
          className={`${adminInputCls} w-28`}
        />
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="px-4 py-2.5 bg-yrupink-600 hover:bg-yrupink-500 disabled:opacity-60 text-white text-[15px] font-semibold rounded-lg flex items-center gap-2"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} ตั้งเลขเริ่ม
        </button>
      </div>
      {msg && (
        <p className={`text-sm ${msg.type === 'ok' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
          {msg.text}
        </p>
      )}
      <p className="text-xs text-amber-600 dark:text-amber-400">
        ⚠ เลขรันนับต่อเนื่องทั้งศูนย์ต่อปีที่ออกใบ มีผลกับทุกกิจกรรม และตั้งได้ไม่ต่ำกว่าเลขที่ออกไปแล้ว
      </p>
    </div>
  );
};

const AdminField = ({ label, icon, required, className = '', children }) => (
  <div className={className}>
    <label className="text-[15px] font-medium text-slate-800 dark:text-yrugray-200 mb-1.5 flex items-center gap-1.5">
      {icon}
      {label}
      {required && <span className="text-yrupink-500 dark:text-yrupink-400">*</span>}
    </label>
    {children}
  </div>
);

export default CreateAssessment;
