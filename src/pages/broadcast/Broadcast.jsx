import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { broadcastAPI, whatsappAPI } from '../../services/api';
import toast from 'react-hot-toast';
import {
  ArrowPathIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ArrowDownTrayIcon,
  EyeIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  PhotoIcon,
  PlayIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
  UsersIcon,
  XMarkIcon
} from '@heroicons/react/24/outline';

export default function Broadcast() {
  const [broadcasts, setBroadcasts] = useState([]);
  const [whatsapp, setWhatsapp] = useState({});
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedBroadcast, setSelectedBroadcast] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const fetchRef = useRef(false);

  useEffect(() => {
    fetchBroadcasts();
  }, [pagination.page]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden) void fetchBroadcasts({ background: true });
    }, 30000);
    return () => window.clearInterval(interval);
  }, [pagination.page]);

  const metaReady = Boolean(whatsapp?.isConnected);
  const metaVerified = whatsapp?.businessVerificationStatus === 'verified'
    || whatsapp?.accountReviewStatus === 'APPROVED';

  const fetchBroadcasts = async ({ background = false } = {}) => {
    if (fetchRef.current) return;

    fetchRef.current = true;
    if (!background) setLoading(true);
    if (background) setRefreshing(true);

    const [listResult, statsResult, whatsappResult] = await Promise.allSettled([
      broadcastAPI.getBroadcasts({ page: pagination.page, limit: 20 }),
      broadcastAPI.getStats(),
      whatsappAPI.getConfig()
    ]);

    try {
      if (listResult.status === 'fulfilled') {
        const listResponse = listResult.value;
        setBroadcasts(listResponse.data.data || []);
        setPagination((current) => ({ ...current, ...listResponse.data }));
      } else {
        throw listResult.reason;
      }

      if (statsResult.status === 'fulfilled') {
        setStats(statsResult.value.data.data || {});
      }

      if (whatsappResult.status === 'fulfilled') {
        setWhatsapp(whatsappResult.value.data.data || {});
      }
    } catch (error) {
      if (!background) toast.error(error.response?.data?.message || 'Failed to fetch broadcasts');
    } finally {
      setLoading(false);
      setRefreshing(false);
      fetchRef.current = false;
    }
  };

  const handleStart = async (broadcast) => {
    if (!metaReady) {
      toast.error('Connect Meta WhatsApp before starting broadcasts');
      return;
    }

    try {
      await broadcastAPI.startBroadcast(broadcast._id);
      toast.success('Broadcast started');
      fetchBroadcasts();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to start broadcast');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this broadcast?')) return;

    try {
      await broadcastAPI.deleteBroadcast(id);
      toast.success('Broadcast deleted');
      fetchBroadcasts();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete broadcast');
    }
  };

  const handleResume = async (broadcast) => {
    try {
      const response = await broadcastAPI.resumeBroadcast(broadcast._id);
      toast.success(response.data.message || 'Broadcast resumed');
      fetchBroadcasts();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to resume broadcast');
    }
  };

  const handleRetryFailed = async (broadcast) => {
    if (!confirm(`Retry ${broadcast.failedCount || 0} failed recipient(s)?`)) return;

    try {
      const response = await broadcastAPI.resumeBroadcast(broadcast._id, { retryFailed: true });
      toast.success(response.data.message || 'Retry started');
      fetchBroadcasts();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to retry recipients');
    }
  };

  const handleResendStale = async (broadcast) => {
    if (!confirm('Fresh send stale reused recipients in this broadcast?')) return;

    try {
      const response = await broadcastAPI.resumeBroadcast(broadcast._id, { resendStale: true });
      toast.success(response.data.message || 'Fresh send started');
      fetchBroadcasts();
      if (selectedBroadcast?._id === broadcast._id) {
        const details = await broadcastAPI.getBroadcast(broadcast._id);
        setSelectedBroadcast(details.data.data);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to fresh send recipients');
    }
  };

  const handleOpenDetails = async (broadcast) => {
    setSelectedBroadcast(broadcast);
    setLoadingDetails(true);
    try {
      const response = await broadcastAPI.getBroadcast(broadcast._id);
      setSelectedBroadcast(response.data.data);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not load recipient report');
    } finally {
      setLoadingDetails(false);
    }
  };

  const totals = useMemo(() => {
    const sent = broadcasts.reduce((sum, item) => sum + (item.sentCount || 0), 0);
    const failed = broadcasts.reduce((sum, item) => sum + (item.failedCount || 0), 0);
    const recipients = broadcasts.reduce((sum, item) => sum + (item.totalRecipients || 0), 0);
    const completed = broadcasts.filter((item) => item.status === 'completed').length;
    const scheduled = broadcasts.filter((item) => item.status === 'scheduled').length;
    const drafts = broadcasts.filter((item) => item.status === 'draft').length;
    const processing = broadcasts.filter((item) => item.status === 'processing').length;
    const failedStatus = broadcasts.filter((item) => item.status === 'failed').length;
    return { sent, failed, recipients, completed, scheduled, drafts, processing, failedStatus };
  }, [broadcasts]);

  const statusRows = [
    { label: 'Draft', value: totals.drafts, color: 'bg-sky-500' },
    { label: 'Scheduled', value: totals.scheduled || stats.scheduled || 0, color: 'bg-amber-400' },
    { label: 'Processing', value: totals.processing || stats.processing || 0, color: 'bg-emerald-500' },
    { label: 'Completed', value: totals.completed || stats.completed || 0, color: 'bg-green-600' },
    { label: 'Failed', value: totals.failedStatus || stats.failed || 0, color: 'bg-rose-500' }
  ];
  const deliveryPercent = totals.recipients ? Math.min(Math.round((totals.sent / totals.recipients) * 100), 100) : 0;
  const statusTabs = [
    { value: 'all', label: 'All', count: broadcasts.length },
    { value: 'draft', label: 'Draft', count: totals.drafts },
    { value: 'scheduled', label: 'Scheduled', count: totals.scheduled },
    { value: 'processing', label: 'Processing', count: totals.processing },
    { value: 'completed', label: 'Completed', count: totals.completed },
    { value: 'failed', label: 'Failed', count: totals.failedStatus }
  ];
  const filteredBroadcasts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return broadcasts.filter((broadcast) => {
      if (statusFilter !== 'all' && broadcast.status !== statusFilter) return false;
      if (!query) return true;

      return [
        broadcast.name,
        broadcast.message,
        broadcast.status,
        broadcast.type,
        broadcast.templateName
      ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
    });
  }, [broadcasts, search, statusFilter]);

  const ConnectIcon = metaReady ? ShieldCheckIcon : ExclamationTriangleIcon;

  return (
    <div className="bc-page">
      <header className="bc-head">
        <div className="min-w-0">
          <p className="bc-eyebrow">Broadcasts</p>
          <h1>Meta Campaign Console</h1>
          <p className="bc-sub">Create, schedule, and monitor WhatsApp template campaigns from one place.</p>
        </div>
        <div className="bc-head-actions">
          <button
            type="button"
            onClick={() => fetchBroadcasts()}
            className="btn-outline bc-btn"
            disabled={loading || refreshing}
          >
            <ArrowPathIcon className={`h-5 w-5 ${loading || refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link to="/broadcast/create" className="btn-primary bc-btn">
            <PlusIcon className="h-5 w-5" />
            New Broadcast
          </Link>
        </div>
      </header>

      <section className={`bc-connect ${metaReady ? 'is-ready' : 'is-warn'}`}>
        <div className="bc-connect-icon">
          <ConnectIcon className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="bc-connect-title">
            <h2>{metaReady ? 'Broadcast channel connected' : 'Connect Meta before broadcasting'}</h2>
            <span className={`bc-pill ${metaReady ? 'is-green' : 'is-amber'}`}>
              <span className="bc-dot" />
              {metaReady ? 'Connected' : 'Not connected'}
            </span>
          </div>
          <p>
            {metaReady
              ? `${whatsapp.phoneNumber || 'Your WhatsApp number'} is ready for approved template campaigns.`
              : 'Broadcasts require a connected Meta WhatsApp Business number and approved message templates.'}
          </p>
          <div className="bc-connect-meta">
            <span><b>Number:</b> {whatsapp.phoneNumber || 'Not connected'}</span>
            <span><b>Verification:</b> {metaVerified ? 'Verified' : metaReady ? 'Review pending' : 'Not connected'}</span>
            <span><b>Templates:</b> Approved only</span>
          </div>
        </div>
        <Link to="/whatsapp-setup" className="bc-connect-btn">
          {metaReady ? 'Manage Meta' : 'Connect Meta'}
        </Link>
      </section>

      <section className="bc-stats">
        <SummaryTile label="Total campaigns" value={pagination.total || 0} icon={MegaphoneIcon} />
        <SummaryTile label="Processing" value={stats.processing || 0} icon={ArrowPathIcon} />
        <SummaryTile label="Recipients" value={totals.recipients} icon={UsersIcon} />
        <SummaryTile label="Sent" value={totals.sent} icon={CheckCircleIcon} />
        <SummaryTile label="Delivery rate" value={`${deliveryPercent}%`} icon={ChartBarIcon} />
      </section>

      <section className="bc-overview">
        <div className="card bc-card">
          <div className="bc-card-head">
            <div>
              <h2>Campaign Pipeline</h2>
              <p>Status distribution for campaigns on this page.</p>
            </div>
            <ChartBarIcon className="h-6 w-6 shrink-0 text-primary" />
          </div>
          <MiniBarChart rows={statusRows} />
        </div>
        <div className="card bc-card">
          <div className="bc-card-head">
            <div>
              <h2>Delivery Health</h2>
              <p>Sent vs failed across visible campaigns.</p>
            </div>
            <span className={`bc-pill ${deliveryPercent > 80 ? 'is-green' : 'is-blue'}`}>{deliveryPercent}% sent</span>
          </div>
          <div className="bc-progress-track">
            <div style={{ width: `${deliveryPercent}%` }} />
          </div>
          <div className="bc-health-row">
            <div>
              <span>Sent</span>
              <b>{totals.sent}</b>
            </div>
            <div>
              <span>Failed</span>
              <b className={totals.failed ? 'bc-text-rose' : ''}>{totals.failed}</b>
            </div>
          </div>
        </div>
      </section>

      <section className="card bc-history">
        <div className="bc-history-head">
          <div>
            <h2>Broadcast History</h2>
            <p>Auto-refreshes while broadcasts are processing.</p>
          </div>
          <div className="bc-tools">
            <label className="bc-search">
              <MagnifyingGlassIcon />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search campaign, status, message..."
              />
            </label>
            <span className="bc-live">
              <span className={`bc-dot ${refreshing ? 'is-amber' : 'is-green'}`} />
              {filteredBroadcasts.length}/{broadcasts.length}
            </span>
          </div>
        </div>

        <div className="bc-tabs" role="tablist" aria-label="Filter broadcasts by status">
          {statusTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.value}
              className={`bc-tab ${statusFilter === tab.value ? 'is-active' : ''}`}
              onClick={() => setStatusFilter(tab.value)}
            >
              {tab.label}
              <span>{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="bc-table-wrap">
          <table className="mobile-card-table bc-table">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Audience</th>
                <th>Status</th>
                <th>Progress</th>
                <th>Created</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="bc-cell-center">
                    <div className="bc-spinner" />
                  </td>
                </tr>
              ) : filteredBroadcasts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="bc-cell-center">
                    <div className="bc-empty">
                      <MegaphoneIcon />
                      <b>{search || statusFilter !== 'all' ? 'No matching broadcasts' : 'No broadcasts yet'}</b>
                      <p>{search || statusFilter !== 'all' ? 'Try a different search or status filter.' : 'Create your first Meta template campaign.'}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredBroadcasts.map((broadcast) => (
                  <tr key={broadcast._id}>
                    <td data-label="Campaign">
                      <div className="bc-campaign">
                        <div className="bc-campaign-icon">
                          <MegaphoneIcon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="bc-campaign-name">{broadcast.name}</p>
                          <p className="bc-campaign-type">{broadcast.type || 'utility'} template</p>
                        </div>
                      </div>
                      <div className="bc-campaign-msg">
                        {broadcast.media?.url && <PhotoIcon className="h-4 w-4 shrink-0" />}
                        <p>{broadcast.message}</p>
                      </div>
                    </td>
                    <td data-label="Audience">
                      <div className="bc-audience">
                        <b>{broadcast.totalRecipients || 0}</b>
                        <span>recipients</span>
                      </div>
                    </td>
                    <td data-label="Status">
                      <StatusBadge status={broadcast.status} />
                    </td>
                    <td data-label="Progress">
                      <Progress sent={broadcast.sentCount || 0} failed={broadcast.failedCount || 0} total={broadcast.totalRecipients || 0} />
                    </td>
                    <td data-label="Created">
                      <span className="bc-date">{new Date(broadcast.createdAt).toLocaleDateString()}</span>
                    </td>
                    <td data-label="Actions">
                      <div className="bc-actions">
                        {(broadcast.status === 'draft' || broadcast.status === 'scheduled') && (
                          <button
                            type="button"
                            onClick={() => handleStart(broadcast)}
                            className="bc-icon-btn is-green"
                            title="Start"
                            aria-label={`Start ${broadcast.name}`}
                            disabled={!metaReady}
                          >
                            <PlayIcon className="h-5 w-5" />
                          </button>
                        )}
                        {broadcast.status === 'processing' && (
                          <>
                            <span className="bc-spin-inline">
                              <ArrowPathIcon className="h-5 w-5 animate-spin" />
                            </span>
                            <button
                              type="button"
                              onClick={() => handleResume(broadcast)}
                              className="bc-icon-btn is-green"
                              title="Resume pending recipients"
                              aria-label={`Resume ${broadcast.name}`}
                            >
                              <PlayIcon className="h-5 w-5" />
                            </button>
                          </>
                        )}
                        {(broadcast.failedCount || 0) > 0 && broadcast.status !== 'processing' && (
                          <button
                            type="button"
                            onClick={() => handleRetryFailed(broadcast)}
                            className="bc-icon-btn is-amber"
                            title="Retry failed recipients"
                            aria-label={`Retry failed recipients for ${broadcast.name}`}
                            disabled={!metaReady}
                          >
                            <ArrowPathIcon className="h-5 w-5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(broadcast)}
                          className="bc-icon-btn is-blue"
                          title="View recipient report"
                          aria-label={`View recipient report for ${broadcast.name}`}
                        >
                          <EyeIcon className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(broadcast._id)}
                          className="bc-icon-btn is-rose"
                          title="Delete"
                          aria-label={`Delete ${broadcast.name}`}
                          disabled={broadcast.status === 'processing'}
                        >
                          <TrashIcon className="h-5 w-5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.pages > 1 && (
          <div className="bc-pager">
            <p>Page {pagination.page} of {pagination.pages}</p>
            <div className="bc-pager-btns">
              <button
                type="button"
                onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}
                disabled={pagination.page === 1}
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}
                disabled={pagination.page === pagination.pages}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {selectedBroadcast && (
        <RecipientReport
          broadcast={selectedBroadcast}
          loading={loadingDetails}
          onClose={() => setSelectedBroadcast(null)}
          onResendStale={handleResendStale}
        />
      )}

      <style>{BROADCAST_STYLES}</style>
    </div>
  );
}

function RecipientReport({ broadcast, loading, onClose, onResendStale }) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const recipients = broadcast.recipients || [];
  const filtered = recipients.filter((recipient) => {
    const effectiveStatus = getEffectiveRecipientStatus(recipient);
    const matchesStatus = statusFilter === 'all' || effectiveStatus === statusFilter;
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery = !normalizedQuery || [recipient.name, recipient.phone, recipient.error, recipient.errorDetails]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedQuery));
    return matchesStatus && matchesQuery;
  });
  const counts = recipients.reduce((result, recipient) => {
    const effectiveStatus = getEffectiveRecipientStatus(recipient);
    result[effectiveStatus] = (result[effectiveStatus] || 0) + 1;
    return result;
  }, {});
  const staleReusedCount = recipients.filter((recipient) => isStaleReusedRecipient(broadcast, recipient)).length;
  const exportRecipients = (status) => {
    const rows = status === 'all'
      ? recipients
      : recipients.filter((recipient) => getEffectiveRecipientStatus(recipient) === status);
    if (!rows.length) {
      toast.error(`No ${status === 'all' ? '' : `${status} `}recipients available to download`);
      return;
    }

    const columns = [
      ['Name', (recipient) => recipient.name || ''],
      ['Phone', (recipient) => recipient.phone || ''],
      ['Status', (recipient) => getEffectiveRecipientStatus(recipient)],
      ['Sent At', (recipient) => formatCsvDate(recipient.sentAt)],
      ['Delivered At', (recipient) => formatCsvDate(recipient.deliveredAt)],
      ['Read At', (recipient) => formatCsvDate(recipient.readAt)],
      ['Failed At', (recipient) => getEffectiveRecipientStatus(recipient) === 'failed' ? formatCsvDate(recipient.failedAt) : ''],
      ['Meta Message ID', (recipient) => recipient.messageId || ''],
      ['Error Code', (recipient) => recipient.errorCode || ''],
      ['Failure Reason', (recipient) => recipient.error || ''],
      ['Error Details', (recipient) => recipient.errorDetails || ''],
      ['Retryable', (recipient) => recipient.retryable === false ? 'No' : getEffectiveRecipientStatus(recipient) === 'failed' ? 'Yes' : '']
    ];
    const csv = [
      columns.map(([heading]) => csvCell(heading)).join(','),
      ...rows.map((recipient) => columns.map(([, read]) => csvCell(read(recipient))).join(','))
    ].join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${toFilename(broadcast.name)}-${status}-recipients.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="bc-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={`Delivery report for ${broadcast.name}`}
      onMouseDown={onClose}
    >
      <section className="bc-drawer-panel" onMouseDown={(event) => event.stopPropagation()}>
        <header className="bc-drawer-head">
          <div className="bc-drawer-title">
            <div className="min-w-0">
              <p className="bc-eyebrow">Delivery Report</p>
              <h2>{broadcast.name}</h2>
              <p>Recipient-level Meta delivery status and failure details.</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="bc-icon-btn is-slate"
              title="Close report"
              aria-label="Close report"
            >
              <XMarkIcon className="h-6 w-6" />
            </button>
          </div>
          <div className="bc-report-stats">
            <ReportStat label="Total" value={broadcast.totalRecipients || recipients.length} tone="slate" />
            <ReportStat label="Sent" value={broadcast.sentCount || 0} tone="blue" />
            <ReportStat label="Delivered" value={broadcast.deliveredCount || 0} tone="green" />
            <ReportStat label="Read" value={broadcast.readCount || 0} tone="emerald" />
            <ReportStat label="Failed" value={broadcast.failedCount || 0} tone="rose" />
          </div>
        </header>

        <div className="bc-drawer-tools">
          <label className="bc-search is-full">
            <MagnifyingGlassIcon />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, phone, or error..."
            />
          </label>
          <div className="bc-drawer-actions">
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="bc-select"
              aria-label="Filter recipients by status"
            >
              <option value="all">All recipients ({recipients.length})</option>
              {['pending', 'sent', 'delivered', 'read', 'failed', 'skipped'].map((status) => (
                <option value={status} key={status}>
                  {status.charAt(0).toUpperCase() + status.slice(1)} ({counts[status] || 0})
                </option>
              ))}
            </select>
            <button type="button" onClick={() => exportRecipients(statusFilter)} className="bc-chip-btn">
              <ArrowDownTrayIcon />
              Export Filter
            </button>
            <button type="button" onClick={() => exportRecipients('failed')} className="bc-chip-btn is-rose">
              <ArrowDownTrayIcon />
              Failed CSV
            </button>
            <button type="button" onClick={() => exportRecipients('sent')} className="bc-chip-btn is-blue">
              <ArrowDownTrayIcon />
              Sent CSV
            </button>
            {staleReusedCount > 0 && (
              <button type="button" onClick={() => onResendStale?.(broadcast)} className="bc-chip-btn is-amber">
                <ArrowPathIcon />
                Fresh Send ({staleReusedCount})
              </button>
            )}
          </div>
        </div>

        <div className="bc-drawer-body">
          {loading ? (
            <div className="bc-report-empty"><div className="bc-spinner" /></div>
          ) : filtered.length === 0 ? (
            <p className="bc-report-empty">No recipients match this filter.</p>
          ) : (
            <table className="mobile-card-table bc-report-table">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Timeline</th>
                  <th>Meta Message ID</th>
                  <th>Failure Details</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((recipient) => (
                  <tr key={recipient._id || `${recipient.phone}-${recipient.messageId || 'pending'}`}>
                    <td data-label="Recipient">
                      <p className="bc-recipient-name">{recipient.name || 'Unknown'}</p>
                      <p className="bc-recipient-phone">{recipient.phone}</p>
                    </td>
                    <td data-label="Status">
                      <RecipientStatusBadge status={getEffectiveRecipientStatus(recipient)} />
                    </td>
                    <td data-label="Timeline" className="bc-timeline">
                      {formatRecipientTimeline(recipient)}
                    </td>
                    <td data-label="Meta ID">
                      <span className="bc-mono">{recipient.messageId || '-'}</span>
                    </td>
                    <td data-label="Failure">
                      {getEffectiveRecipientStatus(recipient) === 'failed' ? (
                        <>
                          <b className="bc-error-title">
                            {recipient.errorCode ? `#${recipient.errorCode} ` : ''}
                            {recipient.error || 'Meta delivery failed'}
                          </b>
                          {recipient.retryable === false && (
                            <span className="bc-error-note">Meta blocked this delivery; retry is unlikely to help.</span>
                          )}
                          {recipient.errorDetails && <span className="bc-error-note">{recipient.errorDetails}</span>}
                        </>
                      ) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

function ReportStat({ label, value, tone }) {
  return (
    <div className={`bc-report-stat is-${tone}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function RecipientStatusBadge({ status = 'pending' }) {
  return <span className={`bc-badge is-${status}`}>{status}</span>;
}

function formatRecipientTimeline(recipient) {
  const rows = [
    ['Sent', recipient.sentAt],
    ['Delivered', recipient.deliveredAt],
    ['Read', recipient.readAt]
  ].filter(([, value]) => value);
  if (getEffectiveRecipientStatus(recipient) === 'failed' && recipient.failedAt) {
    rows.push(['Failed', recipient.failedAt]);
  }
  return rows.length ? rows.map(([label, value]) => <div key={label}><b>{label}:</b> {new Date(value).toLocaleString()}</div>) : '-';
}

function getEffectiveRecipientStatus(recipient = {}) {
  if (recipient.status === 'failed') return 'failed';
  if (recipient.readAt) return 'read';
  if (recipient.deliveredAt) return 'delivered';
  return recipient.status || 'pending';
}

function isStaleReusedRecipient(broadcast, recipient) {
  if (!broadcast?.createdAt || !recipient?.sentAt) return false;
  if (!['sent', 'delivered', 'read'].includes(getEffectiveRecipientStatus(recipient))) return false;

  const createdAt = new Date(broadcast.createdAt).getTime();
  const sentAt = new Date(recipient.sentAt).getTime();
  if (!Number.isFinite(createdAt) || !Number.isFinite(sentAt)) return false;

  return sentAt < createdAt - 60 * 1000;
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function formatCsvDate(value) {
  return value ? new Date(value).toLocaleString() : '';
}

function toFilename(value) {
  return String(value || 'broadcast').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'broadcast';
}

function SummaryTile({ label, value, icon: Icon }) {
  return (
    <div className="bc-stat">
      <div className="bc-stat-icon">
        <Icon className="h-5 w-5" />
      </div>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function StatusBadge({ status }) {
  return <span className={`bc-badge is-${status || 'draft'}`}>{status || 'draft'}</span>;
}

function Progress({ sent, failed, total }) {
  const completed = sent + failed;
  const percent = total ? Math.min(Math.round((completed / total) * 100), 100) : 0;

  return (
    <div className="bc-progress">
      <div className="bc-progress-top">
        <span>{completed}/{total}</span>
        <span>{percent}%</span>
      </div>
      <div className="bc-progress-bar">
        <div style={{ width: `${percent}%` }} />
      </div>
      <p className="bc-progress-sub">{sent} sent, {failed} failed</p>
    </div>
  );
}

function MiniBarChart({ rows }) {
  const max = Math.max(...rows.map((row) => Number(row.value) || 0), 1);

  return (
    <div className="bc-bars">
      {rows.map((row) => {
        const value = Number(row.value) || 0;
        const width = value ? Math.max(8, Math.round((value / max) * 100)) : 2;

        return (
          <div key={row.label}>
            <div className="bc-bar-top">
              <span>{row.label}</span>
              <b>{value}</b>
            </div>
            <div className="bc-bar-track">
              <div className={`bc-bar-fill ${row.color}`} style={{ width: `${width}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const BROADCAST_STYLES = `
  .bc-page { display: grid; gap: 16px; min-width: 0; }
  .bc-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px; }
  .bc-head h1 { margin: 4px 0 0; font-size: 30px; line-height: 1.1; font-weight: 800; letter-spacing: -.01em; color: #0f172a; }
  .bc-eyebrow { margin: 0; font-size: 12px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #075E54; }
  .bc-sub { margin: 6px 0 0; font-size: 14px; color: #64748b; }
  .bc-head-actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .bc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; border-radius: 14px; font-weight: 700; }

  .bc-connect { display: flex; align-items: flex-start; gap: 14px; border-radius: 20px; border: 1px solid #d1fae5; background: linear-gradient(135deg, #f0fdf4, #ffffff); padding: 16px 18px; }
  .bc-connect.is-warn { border-color: #fde68a; background: linear-gradient(135deg, #fffbeb, #ffffff); }
  .bc-connect-icon { display: grid; place-items: center; width: 44px; height: 44px; flex: 0 0 44px; border-radius: 14px; background: #075E54; color: #fff; }
  .bc-connect.is-warn .bc-connect-icon { background: #b45309; }
  .bc-connect-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .bc-connect h2 { margin: 0; font-size: 16px; font-weight: 800; color: #0f172a; }
  .bc-connect p { margin: 4px 0 0; font-size: 13px; line-height: 1.55; color: #475569; }
  .bc-connect-meta { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 10px; font-size: 12px; color: #475569; }
  .bc-connect-meta b { color: #0f172a; font-weight: 700; margin-right: 4px; }
  .bc-connect-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 16px; border-radius: 14px; background: #075E54; color: #fff; font-size: 13px; font-weight: 800; white-space: nowrap; text-decoration: none; transition: transform .18s ease, box-shadow .18s ease; }
  .bc-connect-btn:hover { transform: translateY(-1px); box-shadow: 0 12px 26px rgba(7,94,84,.22); }

  .bc-pill { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 800; white-space: nowrap; }
  .bc-pill.is-green { background: #dcfce7; color: #166534; }
  .bc-pill.is-amber { background: #fef3c7; color: #92400e; }
  .bc-pill.is-blue { background: #dbeafe; color: #1d4ed8; }
  .bc-dot { width: 8px; height: 8px; border-radius: 999px; background: #16a34a; display: inline-block; }
  .bc-dot.is-amber { background: #f59e0b; }
  .bc-dot.is-green { background: #16a34a; }

  .bc-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
  .bc-stat { border: 1px solid #e2e8f0; border-radius: 18px; background: #fff; padding: 14px; box-shadow: 0 10px 26px rgba(7,94,84,.06); min-width: 0; }
  .bc-stat-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: #ecfdf5; color: #075E54; }
  .bc-stat span { display: block; margin-top: 10px; font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #64748b; }
  .bc-stat b { display: block; margin-top: 2px; font-size: 24px; font-weight: 800; color: #0f172a; }

  .bc-overview { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); gap: 14px; }
  .bc-card { border: 1px solid #e2e8f0; border-radius: 20px; background: #fff; padding: 18px; box-shadow: 0 12px 30px rgba(7,94,84,.06); min-width: 0; }
  .bc-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
  .bc-card-head h2 { margin: 0; font-size: 16px; font-weight: 800; color: #0f172a; }
  .bc-card-head p { margin: 3px 0 0; font-size: 13px; color: #64748b; }
  .bc-bars { display: grid; gap: 14px; }
  .bc-bar-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; font-size: 13px; }
  .bc-bar-top span { font-weight: 600; color: #475569; }
  .bc-bar-top b { font-weight: 800; color: #0f172a; }
  .bc-bar-track { height: 10px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
  .bc-bar-fill { height: 100%; border-radius: 999px; transition: width .3s ease; }
  .bc-progress-track { height: 12px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
  .bc-progress-track > div { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #075E54, #25D366); transition: width .3s ease; }
  .bc-health-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
  .bc-health-row > div { border-radius: 14px; background: #f8fafc; padding: 12px; }
  .bc-health-row span { display: block; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #64748b; }
  .bc-health-row b { display: block; margin-top: 2px; font-size: 20px; font-weight: 800; color: #0f172a; }
  .bc-text-rose { color: #be123c !important; }

  .bc-history { border: 1px solid #e2e8f0; border-radius: 20px; background: #fff; box-shadow: 0 14px 36px rgba(7,94,84,.07); overflow: hidden; padding: 0; min-width: 0; }
  .bc-history-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 18px; border-bottom: 1px solid #f1f5f9; }
  .bc-history-head h2 { margin: 0; font-size: 17px; font-weight: 800; color: #0f172a; }
  .bc-history-head p { margin: 3px 0 0; font-size: 13px; color: #64748b; }
  .bc-tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .bc-search { position: relative; display: block; }
  .bc-search svg { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 18px; height: 18px; color: #94a3b8; pointer-events: none; }
  .bc-search input { width: 280px; max-width: 100%; height: 44px; border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; padding: 0 12px 0 38px; font-size: 14px; font-weight: 600; color: #0f172a; outline: none; transition: border-color .18s ease, box-shadow .18s ease; }
  .bc-search input:focus { border-color: #25D366; box-shadow: 0 0 0 4px rgba(37,211,102,.14); }
  .bc-search.is-full { flex: 1 1 240px; width: 100%; }
  .bc-search.is-full input { width: 100%; }
  .bc-live { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; background: #ecfdf5; padding: 6px 10px; font-size: 11px; font-weight: 800; color: #075E54; }

  .bc-tabs { display: flex; gap: 8px; overflow-x: auto; padding: 12px 18px; border-bottom: 1px solid #f1f5f9; scrollbar-width: none; }
  .bc-tabs::-webkit-scrollbar { display: none; }
  .bc-tab { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid #e2e8f0; background: #fff; font-size: 12px; font-weight: 800; color: #475569; cursor: pointer; transition: all .18s ease; }
  .bc-tab span { border-radius: 999px; background: #f1f5f9; padding: 1px 7px; font-size: 11px; color: #475569; }
  .bc-tab.is-active { border-color: #25D366; background: #ecfdf5; color: #075E54; }
  .bc-tab.is-active span { background: #25D366; color: #fff; }

  .bc-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  .bc-table { width: 100%; border-collapse: collapse; }
  .bc-table thead { background: #f8fafc; }
  .bc-table th { padding: 12px 18px; text-align: left; font-size: 11px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; color: #64748b; white-space: nowrap; }
  .bc-table td { padding: 14px 18px; vertical-align: middle; font-size: 14px; color: #334155; }
  .bc-table tbody tr { border-top: 1px solid #f1f5f9; }
  .bc-table tbody tr:hover { background: #f0fdf4; }
  .bc-cell-center { text-align: center; padding: 40px 18px !important; }
  .bc-campaign { display: flex; align-items: center; gap: 12px; min-width: 220px; }
  .bc-campaign-icon { display: grid; place-items: center; width: 40px; height: 40px; flex: 0 0 40px; border-radius: 14px; background: #ecfdf5; color: #075E54; }
  .bc-campaign-icon svg { width: 20px; height: 20px; }
  .bc-campaign-name { font-weight: 800; color: #0f172a; overflow-wrap: anywhere; }
  .bc-campaign-type { margin-top: 2px; font-size: 11px; font-weight: 800; text-transform: capitalize; color: #128C7E; }
  .bc-campaign-msg { margin-top: 5px; max-width: 420px; font-size: 12px; color: #64748b; display: flex; align-items: center; gap: 6px; }
  .bc-campaign-msg p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bc-audience b { display: block; font-size: 15px; font-weight: 800; color: #0f172a; }
  .bc-audience span { font-size: 12px; color: #64748b; }
  .bc-progress { min-width: 170px; }
  .bc-progress-top { display: flex; justify-content: space-between; font-size: 11px; font-weight: 800; color: #64748b; margin-bottom: 6px; }
  .bc-progress-bar { height: 8px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
  .bc-progress-bar > div { height: 100%; border-radius: 999px; background: #075E54; }
  .bc-progress-sub { margin-top: 5px; font-size: 11px; color: #64748b; }
  .bc-date { font-size: 13px; color: #475569; white-space: nowrap; }
  .bc-actions { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
  .bc-spin-inline { display: grid; place-items: center; width: 40px; height: 40px; color: #075E54; }
  .bc-icon-btn { display: grid; place-items: center; width: 40px; height: 40px; flex: 0 0 40px; border-radius: 12px; border: 1px solid transparent; background: transparent; cursor: pointer; transition: background .18s ease, color .18s ease; }
  .bc-icon-btn svg { width: 19px; height: 19px; }
  .bc-icon-btn.is-green { color: #15803d; }
  .bc-icon-btn.is-green:hover { background: #dcfce7; }
  .bc-icon-btn.is-blue { color: #1d4ed8; }
  .bc-icon-btn.is-blue:hover { background: #dbeafe; }
  .bc-icon-btn.is-amber { color: #b45309; }
  .bc-icon-btn.is-amber:hover { background: #fef3c7; }
  .bc-icon-btn.is-rose { color: #be123c; }
  .bc-icon-btn.is-rose:hover { background: #ffe4e6; }
  .bc-icon-btn.is-slate { color: #475569; }
  .bc-icon-btn.is-slate:hover { background: #f1f5f9; }
  .bc-icon-btn:disabled { opacity: .4; cursor: not-allowed; }

  .bc-empty svg { width: 40px; height: 40px; color: #cbd5e1; margin: 0 auto; }
  .bc-empty b { display: block; margin-top: 10px; font-size: 15px; color: #0f172a; }
  .bc-empty p { margin: 4px 0 0; font-size: 13px; color: #64748b; }

  .bc-pager { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px; border-top: 1px solid #f1f5f9; font-size: 13px; color: #64748b; }
  .bc-pager p { margin: 0; }
  .bc-pager-btns { display: flex; gap: 8px; }
  .bc-pager button { min-height: 40px; padding: 0 14px; border-radius: 12px; border: 1px solid #e2e8f0; background: #fff; font-size: 13px; font-weight: 700; color: #334155; cursor: pointer; }
  .bc-pager button:disabled { opacity: .45; cursor: not-allowed; }

  .bc-drawer { position: fixed; inset: 0; z-index: 60; display: flex; justify-content: flex-end; background: rgba(15,23,42,.4); backdrop-filter: blur(3px); }
  .bc-drawer-panel { display: flex; flex-direction: column; width: 100%; max-width: 1040px; height: 100%; background: #fff; box-shadow: -24px 0 60px rgba(15,23,42,.18); min-width: 0; }
  .bc-drawer-head { padding: 18px 20px; border-bottom: 1px solid #e2e8f0; }
  .bc-drawer-title { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .bc-drawer-title h2 { margin: 4px 0 0; font-size: 20px; font-weight: 800; color: #0f172a; overflow-wrap: anywhere; }
  .bc-drawer-title p { margin: 4px 0 0; font-size: 13px; color: #64748b; }
  .bc-report-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
  .bc-report-stat { border-radius: 14px; padding: 10px 12px; }
  .bc-report-stat span { display: block; font-size: 10px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }
  .bc-report-stat b { display: block; margin-top: 2px; font-size: 20px; font-weight: 800; }
  .bc-report-stat.is-slate { background: #f1f5f9; color: #334155; }
  .bc-report-stat.is-blue { background: #dbeafe; color: #1d4ed8; }
  .bc-report-stat.is-green { background: #dcfce7; color: #15803d; }
  .bc-report-stat.is-emerald { background: #d1fae5; color: #047857; }
  .bc-report-stat.is-rose { background: #ffe4e6; color: #be123c; }

  .bc-drawer-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 20px; border-bottom: 1px solid #e2e8f0; }
  .bc-drawer-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .bc-select { height: 44px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; padding: 0 12px; font-size: 13px; font-weight: 700; color: #334155; outline: none; max-width: 100%; }
  .bc-select:focus { border-color: #25D366; }
  .bc-chip-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid #e2e8f0; background: #fff; font-size: 12px; font-weight: 800; color: #334155; cursor: pointer; transition: all .18s ease; white-space: nowrap; }
  .bc-chip-btn svg { width: 16px; height: 16px; }
  .bc-chip-btn:hover { border-color: #a7f3d0; color: #075E54; }
  .bc-chip-btn.is-rose { border-color: #fecdd3; background: #fff1f2; color: #be123c; }
  .bc-chip-btn.is-blue { border-color: #bfdbfe; background: #eff6ff; color: #1d4ed8; }
  .bc-chip-btn.is-amber { border-color: #fde68a; background: #fffbeb; color: #92400e; }

  .bc-drawer-body { flex: 1; min-height: 0; overflow: auto; -webkit-overflow-scrolling: touch; }
  .bc-report-table { width: 100%; border-collapse: collapse; min-width: 860px; }
  .bc-report-table thead { position: sticky; top: 0; z-index: 1; background: #f8fafc; }
  .bc-report-table th { padding: 12px 16px; text-align: left; font-size: 11px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; color: #64748b; white-space: nowrap; }
  .bc-report-table td { padding: 14px 16px; vertical-align: top; font-size: 12px; line-height: 1.5; color: #475569; border-top: 1px solid #f1f5f9; }
  .bc-report-table tbody tr:hover { background: #f8fafc; }
  .bc-recipient-name { font-size: 14px; font-weight: 800; color: #0f172a; }
  .bc-recipient-phone { margin-top: 2px; font-size: 12px; font-weight: 600; color: #64748b; }
  .bc-error-title { color: #be123c; font-weight: 800; }
  .bc-error-note { display: block; margin-top: 4px; font-weight: 700; color: #b45309; }
  .bc-timeline div { white-space: nowrap; }
  .bc-timeline b { color: #334155; }
  .bc-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; word-break: break-all; color: #64748b; }
  .bc-report-empty { padding: 48px 18px; text-align: center; font-size: 13px; font-weight: 700; color: #64748b; }
  .bc-spinner { width: 36px; height: 36px; border-radius: 999px; border: 4px solid #075E54; border-top-color: transparent; animation: bc-spin .8s linear infinite; margin: 0 auto; }
  @keyframes bc-spin { to { transform: rotate(360deg); } }

  .bc-badge { display: inline-flex; align-items: center; border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 800; text-transform: capitalize; white-space: nowrap; }
  .bc-badge.is-draft { background: #e0f2fe; color: #075985; }
  .bc-badge.is-scheduled { background: #fef3c7; color: #92400e; }
  .bc-badge.is-processing { background: #d1fae5; color: #065f46; }
  .bc-badge.is-completed { background: #dcfce7; color: #166534; }
  .bc-badge.is-failed { background: #ffe4e6; color: #be123c; }
  .bc-badge.is-cancelled { background: #f1f5f9; color: #475569; }
  .bc-badge.is-pending { background: #f1f5f9; color: #334155; }
  .bc-badge.is-sent { background: #dbeafe; color: #1d4ed8; }
  .bc-badge.is-delivered { background: #dcfce7; color: #15803d; }
  .bc-badge.is-read { background: #d1fae5; color: #047857; }
  .bc-badge.is-skipped { background: #fef3c7; color: #92400e; }

  .bc-bar-fill.bg-sky-500 { background: #0ea5e9; }
  .bc-bar-fill.bg-amber-400 { background: #fbbf24; }
  .bc-bar-fill.bg-emerald-500 { background: #10b981; }
  .bc-bar-fill.bg-green-600 { background: #16a34a; }
  .bc-bar-fill.bg-rose-500 { background: #f43f5e; }

  @media (max-width: 1180px) {
    .bc-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .bc-overview { grid-template-columns: 1fr; }
  }
  @media (max-width: 760px) {
    .bc-head h1 { font-size: 24px; }
    .bc-head-actions { width: 100%; }
    .bc-head-actions .bc-btn { flex: 1 1 0; }
    .bc-connect { flex-direction: column; }
    .bc-connect-btn { width: 100%; }
    .bc-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .bc-tools { width: 100%; }
    .bc-search { width: 100%; }
    .bc-search input { width: 100%; }
    .bc-card { padding: 14px; }
    .bc-history-head { padding: 14px; }
    .bc-tabs { padding: 10px 14px; }
    .bc-pager { padding: 12px 14px; }
    .bc-drawer-tools { flex-direction: column; align-items: stretch; padding: 12px 14px; }
    .bc-drawer-head { padding: 14px; }
    .bc-drawer-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .bc-select { width: 100%; }
    .bc-report-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .bc-campaign { min-width: 0; }
    .bc-campaign-msg { max-width: 100%; }
    .bc-campaign-msg p { white-space: normal; }
    .bc-progress { min-width: 0; width: 100%; }
    .bc-timeline div { white-space: normal; }
    .bc-actions { flex-wrap: wrap; }
    .bc-pager { flex-direction: column; align-items: stretch; }
    .bc-pager-btns { justify-content: space-between; }
    .bc-pager-btns button { flex: 1 1 0; }
    .bc-drawer-panel { max-width: 100%; }
    .bc-drawer-actions .bc-chip-btn, .bc-drawer-actions .bc-select { width: 100%; }
    table.bc-table td.bc-cell-center { display: block !important; text-align: center !important; padding: 32px 14px !important; }
    table.bc-table td.bc-cell-center > * { max-width: 100%; }
    table.bc-table td[data-label="Actions"] { justify-content: space-between !important; }
    table.bc-table td[data-label="Progress"] > * { max-width: 62%; }
  }
  @media (max-width: 420px) {
    .bc-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .bc-stat { padding: 12px; }
    .bc-stat b { font-size: 20px; }
  }
`;
