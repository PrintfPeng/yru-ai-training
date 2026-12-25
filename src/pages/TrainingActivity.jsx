import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, Calendar, Users, MapPin, Search, Filter, ArrowRight, Loader2, ClipboardList, Tag } from 'lucide-react';
import ActivityDetail from './ActivityDetail';
import Navbar from '../components/Navbar';
import PageBack from '../components/PageBack';
import Breadcrumb from '../components/Breadcrumb';
import { activitiesApi, categoriesApi } from '../api';
import { coursePath, findCourseFromUrl, hasCourseInUrl } from '../utils/courseUrl';
import { formatThaiDate, durationText, registrationWindowState } from '../utils/thaiDate';

// Registration-status chip for a card, based on the real-time window state.
const cardBadge = (row) => {
  if (row?.status === 'assessment') {
    return { label: 'เปิดทำแบบประเมิน', cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/80 dark:text-sky-300' };
  }
  const ws = registrationWindowState(row?.register_open_at, row?.register_close_date);
  if (ws === 'before') return { label: 'ยังไม่เปิดรับสมัคร', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/80 dark:text-amber-300' };
  if (ws === 'closed') return { label: 'ปิดรับสมัครแล้ว', cls: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800/80 dark:text-slate-300' };
  return { label: 'เปิดรับสมัคร', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-300' };
};

// Normalize an API row into the card shape the UI expects.
const normalizeRow = (r) => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  description: r.description,
  location: r.location,
  date: r.start_date ? formatThaiDate(r.start_date) : '',
  endDate: r.end_date ? formatThaiDate(r.end_date) : '',
  duration: r.end_date && r.start_date ? durationText(r.start_date, r.end_date) : '',
  seats: r.capacity,
  seats_left: r.seats_left,
  registrants_count: r.total_registered ?? 0, 
  registerCloseDateDisplay: r.register_close_date ? formatThaiDate(r.register_close_date) : '',
  image: r.cover_image_url,
  level: 'เริ่มต้น',
  categories: Array.isArray(r.categories) ? r.categories : [],
  raw: r,
});

// Current URL rewritten for one course (/c/<id>) or, with null, for the list.
const urlFor = (activity, cat) => {
  const params = new URLSearchParams(window.location.search);
  ['a', 'view', 'cat'].forEach((k) => params.delete(k));
  if (!activity) {
    params.set('view', 'training');
    if (cat) params.set('cat', cat);
  }
  const qs = params.toString();
  return (activity ? coursePath(activity.id) : '/') + (qs ? `?${qs}` : '') + window.location.hash;
};

// ?cat=<category slug> — the shareable per-category link.
const readCatFromUrl = () => {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('cat');
};

const TrainingActivity = ({ onBack, onNavigate, isAdmin }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [categories, setCategories] = useState([]);
  const [catSlug, setCatSlug] = useState(() => readCatFromUrl());

  // Switch category filter and mirror it to ?cat= (pushState → Back works).
  const selectCategory = useCallback((slug) => {
    setCatSlug(slug);
    const params = new URLSearchParams(window.location.search);
    if (slug) params.set('cat', slug); else params.delete('cat');
    const qs = params.toString();
    window.history.pushState({ cat: slug || null }, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    categoriesApi.list()
      .then((rows) => { if (!cancelled) setCategories(Array.isArray(rows) ? rows : []); })
      .catch(() => { /* filter bar just stays hidden */ });
    return () => { cancelled = true; };
  }, []);

  // Mirror selectedActivity to the URL (/c/<id>) so F5 stays on the detail
  // page and the browser Back button pops back to the grid.
  const setSelectedAndSync = useCallback((activity) => {
    setSelectedActivity(activity);
    window.history.pushState({}, '', urlFor(activity, catSlug));
  }, [catSlug]);

  // On browser Back/Forward, re-sync local state from the URL.
  useEffect(() => {
    const onPop = () => {
      setCatSlug(readCatFromUrl());
      setSelectedActivity(findCourseFromUrl(activities) || null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [activities]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      activitiesApi.list({ status: 'published' }),
      activitiesApi.list({ status: 'assessment' }).catch(() => []),
    ])
      .then(([pub, assess]) => {
        if (cancelled) return;
        const mapped = [...(pub || []), ...(assess || [])].map(normalizeRow);
        setActivities(mapped);
        if (hasCourseInUrl()) {
          // Old links become the short one in the address bar; a course that is
          // hidden or deleted falls back to the list.
          const found = findCourseFromUrl(mapped) || null;
          setSelectedActivity(found);
          window.history.replaceState({}, '', urlFor(found, readCatFromUrl()));
        }
      })
      .catch((e) => !cancelled && setLoadError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, []);

  const activeCategory = catSlug ? categories.find((c) => c.slug === catSlug) : null;

  const filteredActivities = activities.filter((a) => {
    if (catSlug && !a.categories.some((c) => c.slug === catSlug)) return false;
    const q = searchQuery.toLowerCase();
    return !q ||
      (a.title || '').toLowerCase().includes(q) ||
      (a.description || '').toLowerCase().includes(q);
  });

  const levelColor = (level) => {
    switch (level) {
      case 'เริ่มต้น':
        return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
      case 'ปานกลาง':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30';
      case 'ขั้นสูง':
        return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30';
      default:
        return 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30';
    }
  };

  if (selectedActivity) {
    return (
      <ActivityDetail
        activity={selectedActivity}
        onBack={() => setSelectedAndSync(null)}
        onNavigate={onNavigate}
        isAdmin={isAdmin}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden transition-colors duration-300 bg-slate-50/50 dark:bg-yrugray-950">
      {/* Abstract Background Glow */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-yrupink-600/10 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[30%] bg-yrupink-500/10 rounded-full blur-[100px] pointer-events-none"></div>

      {/* Header */}
      <Navbar onNavigate={onNavigate} isAdmin={isAdmin} active="training" />

      <main className="flex-grow w-full max-w-7xl mx-auto px-6 py-10 z-10">
        {/* Breadcrumb trail (left) + back to home (right) */}
        <div className="flex items-center justify-between gap-4 mb-6">
          <Breadcrumb
            items={[
              { label: 'หน้าแรก', onClick: () => onNavigate?.('home') },
              catSlug
                ? { label: 'หลักสูตรอบรม', onClick: () => selectCategory(null) }
                : { label: 'หลักสูตรอบรม' },
              ...(catSlug ? [{ label: activeCategory?.name || 'หมวดหมู่' }] : []),
            ]}
          />
          <PageBack onClick={onBack} className="shrink-0" />
        </div>

        {/* Hero Section */}
        <section className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-yrupink-500/10 border border-yrupink-500/30 text-yrupink-600 dark:text-yrupink-400 text-xs font-semibold mb-4">
            {catSlug ? <Tag className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
            {catSlug ? 'หมวดหมู่หลักสูตร' : 'หลักสูตรอบรม AI ทั้งหมด'}
          </div>
          <h1 className="text-3xl md:text-5xl font-black tracking-tight mb-4 text-slate-900 dark:text-white break-words">
            {catSlug ? (activeCategory?.name || 'หมวดหมู่') : 'หลักสูตรและกิจกรรมอบรม'}
          </h1>
          <p className="text-sm md:text-base text-slate-600 dark:text-yrugray-400 max-w-2xl mx-auto">
            {catSlug
              ? (activeCategory?.description || `หลักสูตรและกิจกรรมอบรมในหมวด${activeCategory ? ` "${activeCategory.name}"` : 'นี้'} จากศูนย์ AI มหาวิทยาลัยราชภัฏยะลา`)
              : 'ค้นหาหลักสูตรและกิจกรรมอบรมที่ตรงกับความสนใจของคุณ จากศูนย์ AI มหาวิทยาลัยราชภัฏยะลา'}
          </p>
        </section>

        {/* Search & Filter Bar */}
        <section className="mb-10">
          <div className="bg-white dark:bg-yrugray-900 border border-slate-200/80 dark:border-yrugray-800 rounded-2xl p-4 md:p-5 flex flex-col md:flex-row gap-4 items-stretch md:items-center shadow-xs">
            <div className="relative flex-grow">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="ค้นหาชื่อหลักสูตร หรือรายละเอียด..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-yrugray-800 border border-slate-200 dark:border-yrugray-700 text-slate-900 dark:text-white text-sm placeholder:text-slate-400 focus:outline-none focus:border-yrupink-500 transition-all"
              />
            </div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-yrugray-300 px-2">
              <Filter className="w-4 h-4 text-yrupink-500" />
              <span>พบทั้งหมด {filteredActivities.length} หลักสูตร</span>
            </div>
          </div>

          {/* Category chips — each one is also a shareable link (?cat=<slug>) */}
          {categories.length > 0 && (
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
              {[{ slug: null, name: 'ทั้งหมด' }, ...categories].map((c) => {
                const on = (catSlug || null) === c.slug;
                return (
                  <button
                    key={c.slug || 'all'}
                    type="button"
                    onClick={() => selectCategory(c.slug)}
                    aria-pressed={on}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-sm font-medium transition-colors ${
                      on
                        ? 'bg-yrupink-600 border-yrupink-600 text-white shadow-md shadow-yrupink-500/20'
                        : 'bg-white dark:bg-yrugray-900 border-slate-200 dark:border-yrugray-700 text-slate-700 dark:text-yrugray-200 hover:border-yrupink-500 hover:text-yrupink-600 dark:hover:text-yrupink-400'
                    }`}
                  >
                    {c.name}
                    {c.slug && (
                      <span className={`text-xs tabular-nums ${on ? 'text-white/80' : 'text-slate-400 dark:text-yrugray-500'}`}>
                        {Number(c.activity_count) || 0}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Activities Grid */}
        <section>
          {loading ? (
            <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-16 text-center flex items-center justify-center shadow-xs">
              <Loader2 className="w-7 h-7 text-yrupink-500 animate-spin" />
            </div>
          ) : loadError ? (
            <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-12 text-center shadow-xs">
              <p className="text-rose-600 dark:text-rose-400 text-sm font-medium">โหลดหลักสูตรไม่สำเร็จ: {loadError.message}</p>
            </div>
          ) : filteredActivities.length === 0 ? (
            <div className="bg-white dark:bg-yrugray-900 border border-slate-200 dark:border-yrugray-800 rounded-2xl p-16 text-center shadow-xs">
              <p className="text-slate-500 dark:text-yrugray-400 text-sm">
                {catSlug && !searchQuery ? 'ยังไม่มีหลักสูตรในหมวดหมู่นี้' : 'ไม่พบหลักสูตรที่ตรงกับการค้นหาของคุณ'}
              </p>
              {catSlug && (
                <button
                  type="button"
                  onClick={() => selectCategory(null)}
                  className="mt-4 px-4 py-2 rounded-xl text-sm font-semibold text-yrupink-600 dark:text-yrupink-400 bg-yrupink-500/10 hover:bg-yrupink-500/20 transition-colors"
                >
                  ดูหลักสูตรทั้งหมด
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredActivities.map((a) => {
                const percent = a.seats > 0 ? Math.min(100, Math.round((a.registrants_count / a.seats) * 100)) : 0;
                const badge = cardBadge(a.raw);

                return (
                  <article
                    key={a.id}
                    className="group bg-white dark:bg-yrugray-900 border border-slate-200/90 dark:border-yrugray-800 rounded-2xl overflow-hidden shadow-xs hover:shadow-xl hover:border-yrupink-500/50 transition-all duration-300 flex flex-col justify-between"
                  >
                    <div>
                      {/* Banner รูปภาพด้านบน */}
                      <div className="relative aspect-[16/9] bg-slate-100 dark:bg-yrugray-800 overflow-hidden">
                        {a.image ? (
                          <img
                            src={a.image}
                            alt={a.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-yrupink-500/15 to-yrupink-600/5">
                            <BookOpen className="w-10 h-10 text-yrupink-500" />
                          </div>
                        )}
                        
                        {/* สถานะหลักสูตร — สะท้อนช่วงเวลารับสมัครตามเวลาจริง */}
                        <div className="absolute top-3 right-3 shadow-md">
                          <span className={`px-3 py-1 text-xs font-semibold rounded-full border backdrop-blur-xs ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                      </div>

                      {/* เนื้อหาการ์ด */}
                      <div className="p-5 space-y-4">
                        <div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-yrupink-600 dark:group-hover:text-yrupink-400 transition-colors leading-snug">
                            {a.title}
                          </h3>

                          {a.categories.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {a.categories.map((c) => (
                                <span
                                  key={c.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-yrupink-500/10 text-yrupink-700 dark:text-yrupink-300"
                                >
                                  <Tag className="w-3 h-3" />
                                  {c.name}
                                </span>
                              ))}
                            </div>
                          )}
                           

                          {/* สถิติย่อยแบบ 2 กล่อง (จำนวนรับ / สมัครแล้ว) */}
                          <div className="grid grid-cols-2 gap-2 my-4">
                            <div className="bg-slate-50 dark:bg-yrugray-800/60 p-2.5 rounded-xl border border-slate-100 dark:border-yrugray-800">
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-yrugray-400 mb-0.5">
                                <Users className="w-3.5 h-3.5 text-yrupink-500" />
                                <span>จำนวนรับ</span>
                              </div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                                {a.seats ? `${a.seats} คน` : 'ไม่จำกัด'}
                              </p>
                            </div>

                            <div className="bg-slate-50 dark:bg-yrugray-800/60 p-2.5 rounded-xl border border-slate-100 dark:border-yrugray-800">
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-yrugray-400 mb-0.5">
                                <ClipboardList className="w-3.5 h-3.5 text-blue-500" />
                                <span>สมัครแล้ว</span>
                              </div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                                {a.registrants_count} คน
                              </p>
                            </div>
                          </div>

                          {/* ข้อมูลรายละเอียด (วันที่, สถานที่) */}
                          <div className="space-y-2 text-xs text-slate-600 dark:text-yrugray-300 pt-2 border-t border-slate-100 dark:border-yrugray-800">
                            {a.registerCloseDateDisplay && (
                                <div className="flex items-center justify-between text-slate-500 dark:text-yrugray-400">
                                  <span>ปิดรับสมัคร:</span>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">{a.registerCloseDateDisplay}</span>
                                </div>
                              )}
                            <div className="flex items-start gap-2">
                              <Calendar className="w-4 h-4 text-yrupink-500 shrink-0 mt-0.5" />
                              <div>
                                <span className="text-slate-400 block text-[11px]">ช่วงอบรม</span>
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {a.date}{a.endDate && a.date !== a.endDate ? ` - ${a.endDate}` : ''}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <MapPin className="w-4 h-4 text-yrupink-500 shrink-0 mt-0.5" />
                              <div>
                                <span className="text-slate-400 block text-[11px]">สถานที่</span>
                                <span className="font-semibold text-slate-800 dark:text-slate-200 break-words">{a.location || 'ยังไม่ระบุสถานที่'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* แถบสัดส่วนผู้สมัคร (Progress Bar) & ปุ่มกด */}
                    <div className="p-5 pt-0 space-y-3"> 
                      <button
                        onClick={() => setSelectedAndSync(a)}
                        className="w-full py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs font-bold text-white bg-yrupink-600 hover:bg-yrupink-500 shadow-md shadow-yrupink-500/20 transition-all"
                      >
                        ดูรายละเอียดหลักสูตร
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )} 
        </section>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-slate-200 dark:border-yrugray-800 bg-white dark:bg-yrugray-900 mt-auto py-6 text-center text-xs text-slate-500 dark:text-yrugray-400">
        <div className="max-w-7xl mx-auto px-6">
          &copy; {new Date().getFullYear()} AI Center YRU, มหาวิทยาลัยราชภัฏยะลา. สงวนลิขสิทธิ์
        </div>
      </footer>
    </div>
  );
};

export default TrainingActivity;