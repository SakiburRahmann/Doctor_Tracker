'use client';

/**
 * Doctors list page.
 * All list state lives in the URL (searchParams): shareable, refresh-safe,
 * and back-button friendly. Search is debounced; every change triggers exactly
 * one API request thanks to the useApi dependency key.
 */
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Protected from '@/components/Protected';
import Pagination from '@/components/Pagination';
import DoctorFormModal from '@/components/DoctorFormModal';
import PatientFormModal from '@/components/PatientFormModal';
import { AnimatePresence, motion } from 'motion/react';
import useFocusTrap from '@/lib/useFocusTrap';
import { Icon } from '@/components/icons';
import { useApi } from '@/lib/useApi';
import { api } from '@/lib/api';
import { PageHeader, LoadingTable, ErrorState, EmptyState } from '@/components/ui';
import { springs } from '@/components/motion-kit';
import { formatDate, STATUS_STYLES, debounce } from '@/lib/utils';
import Avatar from '@/components/Avatar';

function DoctorsBody() {
  const router = useRouter();
  const sp = useSearchParams();

  const page = Math.max(Number(sp.get('page')) || 1, 1);
  const limit = Number(sp.get('limit')) || 10;
  const search = sp.get('search') || '';
  const specialization = sp.get('specialization') || '';
  const hospital = sp.get('hospital') || '';
  const status = sp.get('status') || '';
  const createdFrom = sp.get('createdFrom') || '';
  const createdTo = sp.get('createdTo') || '';
  const sort = sp.get('sort') || 'newest';

  const params = useMemo(
    () => ({ page, limit, search, specialization, hospital, status, createdFrom, createdTo, sort }),
    [page, limit, search, specialization, hospital, status, createdFrom, createdTo, sort]
  );

  const { data: doctors, meta, loading, error, refetch } = useApi('/api/doctors', params, {
    persist: true,
  });
  const { data: doctorMeta } = useApi('/api/doctors/meta');
  const { data: allActive } = useApi('/api/doctors', { limit: 100, status: 'active', sort: 'name' });

  const [showDoctorModal, setShowDoctorModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [addPatientFor, setAddPatientFor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const closeDelete = useCallback(() => {
    setDeleting(null);
    setDeleteError('');
  }, []);
  const confirmRef = useRef(null);
  useFocusTrap(confirmRef, !!deleting, closeDelete);

  const setParam = useCallback(
    (patch, resetPage = true) => {
      const next = new URLSearchParams(sp.toString());
      Object.entries(patch).forEach(([k, v]) => {
        if (v === '' || v === null || v === undefined) next.delete(k);
        else next.set(k, String(v));
      });
      if (resetPage && !('page' in patch)) next.delete('page');
      router.replace(`/doctors?${next.toString()}`, { scroll: false });
    },
    [sp, router]
  );

  // One debounced function for the life of the page; the ref keeps it pointed at
  // the latest setParam so a pending keystroke never applies stale URL params.
  const setParamRef = useRef(setParam);
  useEffect(() => {
    setParamRef.current = setParam;
  }, [setParam]);
  const debouncedSearch = useMemo(() => debounce((v) => setParamRef.current({ search: v }), 350), []);

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/api/doctors/${deleting._id}`);
      closeDelete();
      refetch();
    } catch (err) {
      // Keep the dialog open and say why, instead of a blocking browser alert.
      setDeleteError(err.message || 'Delete failed. Please try again.');
    }
  };

  const activeFilters = search || specialization || hospital || status || createdFrom || createdTo;

  return (
    <>
      <PageHeader
        title="Doctors"
        meta={meta ? `${meta.total} on register` : undefined}
        actions={
          <button className="btn-primary" onClick={() => { setEditingDoctor(null); setShowDoctorModal(true); }}>
            {Icon.userPlus({ size: 15 })} Add doctor
          </button>
        }
      />

      {/* Filter toolbar */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springs.soft, delay: 0.1 }}
        className="card mb-4 flex flex-col gap-3 p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-3">
              {Icon.search({ size: 15 })}
            </span>
            <input
              className="input h-9 rounded-full pl-9"
              defaultValue={search}
              placeholder="Search name, specialization, hospital, or email"
              onChange={(e) => debouncedSearch(e.target.value)}
            />
          </div>
          <select className="pill-select" value={specialization} onChange={(e) => setParam({ specialization: e.target.value })} aria-label="Filter by specialization">
            <option value="">All specializations</option>
            {(doctorMeta?.specializations || []).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select className="pill-select" value={hospital} onChange={(e) => setParam({ hospital: e.target.value })} aria-label="Filter by hospital">
            <option value="">All hospitals</option>
            {(doctorMeta?.hospitals || []).map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
          <select className="pill-select" value={status} onChange={(e) => setParam({ status: e.target.value })} aria-label="Filter by status">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select className="pill-select" value={sort} onChange={(e) => setParam({ sort: e.target.value })} aria-label="Sort order">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name (A-Z)</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-ink-3">
          <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-3">{Icon.calendar({ size: 13 })} Registered</span>
          <input type="date" className="h-8 rounded-full border border-line bg-surface px-3 text-[12px] text-ink-2 outline-none transition focus:border-accent-hover" value={createdFrom} onChange={(e) => setParam({ createdFrom: e.target.value })} aria-label="Registered from" />
          <span>to</span>
          <input type="date" className="h-8 rounded-full border border-line bg-surface px-3 text-[12px] text-ink-2 outline-none transition focus:border-accent-hover" value={createdTo} onChange={(e) => setParam({ createdTo: e.target.value })} aria-label="Registered to" />
          <AnimatePresence>
            {activeFilters && (
              <motion.button
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={springs.snappy}
                onClick={() => router.replace('/doctors')}
                className="ml-auto flex items-center gap-1 font-semibold text-accent-strong transition-colors hover:text-accent-strong"
              >
                {Icon.close({ size: 12 })} Clear filters
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      {error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : loading ? (
        <LoadingTable rows={6} cols={5} />
      ) : !doctors || doctors.length === 0 ? (
        <EmptyState
          title="No doctors match these filters"
          hint="Clear the filters, or add the first doctor."
          action={
            <button className="btn-primary mt-2" onClick={() => { setEditingDoctor(null); setShowDoctorModal(true); }}>
              {Icon.userPlus({ size: 15 })} Add doctor
            </button>
          }
        />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.soft, delay: 0.18 }}
          className="table-wrap invert-panel"
        >
          <table className="min-w-full">
            <thead>
              <tr>
                <th className="th">Doctor</th>
                <th className="th">Specialization</th>
                <th className="th hidden md:table-cell">Hospital</th>
                <th className="th hidden lg:table-cell">Contact</th>
                <th className="th hidden sm:table-cell">Added</th>
                <th className="th">Status</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {doctors.map((d, i) => (
                <motion.tr
                  key={d._id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...springs.soft, delay: 0.2 + i * 0.045 }}
                  className="group transition-colors duration-150 hover:bg-surface-2/60"
                >
                  <td className="td">
                    <div className="flex items-center gap-3">
                      <Avatar id={d._id} name={d.name} kind="doctor" size={30} />
                      <div className="min-w-0">
                        <Link href={`/doctors/${d._id}`} className="font-semibold text-ink transition hover:text-accent-strong">
                          {d.name}
                        </Link>
                        <p className="truncate text-xs text-ink-3">{d.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="td font-medium text-ink-2">{d.specialization}</td>
                  <td className="td hidden md:table-cell text-ink-2">{d.hospital}</td>
                  <td className="td hidden lg:table-cell font-mono text-[13px] text-ink-2 tnum">{d.phone}</td>
                  <td className="td hidden sm:table-cell font-mono text-[13px] text-ink-3 tnum">{formatDate(d.createdAt)}</td>
                  <td className="td">
                    <span className={`badge ${STATUS_STYLES[d.status]}`}>{d.status}</span>
                  </td>
                  <td className="td text-right">
                    <div className="inline-flex items-center gap-0.5 text-ink-3 transition duration-150 group-hover:text-ink">
                      <motion.button
                        title="Add patient for this doctor"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.9 }}
                        transition={springs.snappy}
                        onClick={() => setAddPatientFor(d)}
                        className="icon-btn hover:bg-surface-2 hover:text-accent-strong"
                      >
                        {Icon.userPlus({ size: 15 })}
                      </motion.button>
                      <motion.button
                        title="Edit doctor"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.9 }}
                        transition={springs.snappy}
                        onClick={() => { setEditingDoctor(d); setShowDoctorModal(true); }}
                        className="icon-btn"
                      >
                        {Icon.pen({ size: 15 })}
                      </motion.button>
                      <motion.button
                        title="Delete doctor"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.9 }}
                        transition={springs.snappy}
                        onClick={() => setDeleting(d)}
                        className="icon-btn icon-btn-danger"
                      >
                        {Icon.trash({ size: 15 })}
                      </motion.button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={page}
            limit={limit}
            total={meta?.total || 0}
            totalPages={meta?.totalPages || 1}
            onPage={(p) => setParam({ page: p }, false)}
            onLimit={(l) => setParam({ limit: l, page: 1 }, false)}
          />
        </motion.div>
      )}

      {/* Modals */}
      <DoctorFormModal
        open={showDoctorModal}
        doctor={editingDoctor}
        onClose={() => setShowDoctorModal(false)}
        onSaved={() => {
          setShowDoctorModal(false);
          refetch();
        }}
      />

      <PatientFormModal
        open={!!addPatientFor}
        doctors={allActive || []}
        defaultDoctorId={addPatientFor?._id}
        onClose={() => setAddPatientFor(null)}
        onSaved={() => {
          setAddPatientFor(null);
          refetch();
        }}
      />

      {/* Delete confirmation */}
      <AnimatePresence>
        {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
            onClick={closeDelete}
          />
          <motion.div
            ref={confirmRef}
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 26, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={springs.soft}
            className="relative z-10 w-full max-w-sm rounded-card border border-line bg-surface p-6 shadow-pop">
            <div className="mb-3 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-danger-soft text-danger">{Icon.trash({ size: 18 })}</span>
              <h2 className="text-base font-semibold text-ink">Delete doctor</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink-2">
              <span className="font-semibold text-ink">{deleting.name}</span> and{' '}
              <span className="font-semibold text-ink">all of their patients</span> will be permanently removed.
              This action cannot be undone.
            </p>
            {deleteError && (
              <p role="alert" className="mt-3 rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">
                {deleteError}
              </p>
            )}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <motion.button
                whileTap={{ scale: 0.96 }}
                transition={springs.snappy}
                className="btn-secondary"
                onClick={closeDelete}
              >
                Cancel
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                transition={springs.snappy}
                className="btn-danger"
                onClick={confirmDelete}
              >
                Delete permanently
              </motion.button>
            </div>
          </motion.div>
        </div>
        )}
      </AnimatePresence>
    </>
  );
}

export default function DoctorsPage() {
  return (
    <Protected>
      <DoctorsBody />
    </Protected>
  );
}
