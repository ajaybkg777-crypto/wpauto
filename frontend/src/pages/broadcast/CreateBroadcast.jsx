import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { broadcastAPI, leadAPI, templateAPI, whatsappAPI } from '../../services/api';
import toast from 'react-hot-toast';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  CursorArrowRaysIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  PhotoIcon,
  ShieldCheckIcon,
  TrashIcon,
  DocumentArrowUpIcon,
  UsersIcon,
  XMarkIcon
} from '@heroicons/react/24/outline';

const initialForm = {
  name: '',
  message: '',
  templateId: '',
  templateVariables: [],
  media: null,
  recipientType: 'status',
  statusFilter: 'interested',
  tagFilter: '',
  selectedLeads: [],
  csvRecipients: [],
  csvColumns: [],
  csvFilename: '',
  scheduledAt: '',
  type: 'marketing'
};

const detectVariables = (body = '') => {
  const matches = String(body).match(/{{\s*\d+\s*}}/g) || [];
  return [...new Set(matches.map((match) => match.replace(/[{}\s]/g, '')))]
    .sort((left, right) => Number(left) - Number(right));
};

const isPublicUrl = (url = '') => /^https?:\/\//i.test(url);

const toLocalDateTimeValue = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const parseCsvText = (text = '') => {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => String(value || '').trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  row.push(cell);
  if (row.some((value) => String(value || '').trim())) rows.push(row);
  return rows;
};

const csvRowsToObjects = (text = '') => {
  const rows = parseCsvText(text);
  if (rows.length < 2) return { columns: [], recipients: [] };
  const columns = rows[0].map((column) => String(column || '').trim()).filter(Boolean);
  const recipients = rows.slice(1).map((row) => {
    return columns.reduce((item, column, index) => {
      item[column] = String(row[index] || '').trim();
      return item;
    }, {});
  }).filter((row) => getRowPhoneValue(row));
  return { columns, recipients };
};

const xmlTextToObjects = (text = '') => {
  const parser = new DOMParser();
  const document = parser.parseFromString(text, 'application/xml');
  const parserError = document.querySelector('parsererror');
  if (parserError) throw new Error('Invalid XML file');

  const allElements = Array.from(document.querySelectorAll('*'));
  const recordElements = allElements.filter((element) => {
    const childElements = Array.from(element.children);
    if (!childElements.length) return false;
    return childElements.some((child) => /^(phone|mobile|number)$/i.test(child.tagName));
  });

  const recipients = recordElements.map((element) => {
    const row = {};
    Array.from(element.attributes || []).forEach((attribute) => {
      row[attribute.name] = String(attribute.value || '').trim();
    });
    Array.from(element.children).forEach((child) => {
      if (child.children.length) return;
      row[child.tagName] = String(child.textContent || '').trim();
    });
    return row;
  }).filter((row) => getRowPhoneValue(row));

  const columns = [...new Set(recipients.flatMap((row) => Object.keys(row)))];
  return { columns, recipients };
};

const getAudienceRowsFromFile = (text = '', filename = '', type = '') => {
  const cleanText = String(text || '').replace(/^\uFEFF/, '').trim();
  const isXml = /\.xml$/i.test(filename) || /xml/i.test(type) || cleanText.startsWith('<');
  return isXml ? xmlTextToObjects(cleanText) : csvRowsToObjects(cleanText);
};

const normalizeColumnKey = (value = '') => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '');

const isPhoneColumn = (column = '') => {
  const key = normalizeColumnKey(column);
  return [
    'phone',
    'mobile',
    'number',
    'phoneno',
    'mobileno',
    'contactno',
    'whatsapp',
    'whatsappno',
    'contact',
    'cell',
    'cellphone'
  ].includes(key)
    || key.includes('phonenumber')
    || key.includes('mobilenumber')
    || key.includes('whatsappnumber')
    || key.includes('contactnumber');
};

const getPhoneColumn = (columns = []) => columns.find((column) => isPhoneColumn(column));
const getRowPhoneValue = (row = {}) => {
  const phoneColumn = getPhoneColumn(Object.keys(row));
  return phoneColumn ? row[phoneColumn] : '';
};
const getVariableColumns = (columns = []) => columns.filter((column) => !isPhoneColumn(column));
const MEDIA_ACCEPT_BY_TYPE = {
  image: 'image/png,image/jpeg,image/webp',
  video: 'video/mp4,video/3gpp',
  document: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv'
};
const MEDIA_LIMITS = {
  image: { bytes: 25 * 1024 * 1024, label: '25MB' },
  video: { bytes: 16 * 1024 * 1024, label: '16MB' },
  document: { bytes: 25 * 1024 * 1024, label: '25MB' }
};

const getHeaderMediaType = (headerType = 'none') => ['image', 'video', 'document'].includes(headerType) ? headerType : '';

const resolvePreviewVariableValue = (value = '', formData = {}) => {
  const sampleRow = formData.csvRecipients?.[0] || {};
  const samplePhone = getRowPhoneValue(sampleRow) || '919826763101';
  const context = {
    lead_name: sampleRow.Name || sampleRow.name || 'Sample Parent',
    name: sampleRow.Name || sampleRow.name || 'Sample Parent',
    school_name: 'BKG International School',
    phone: samplePhone,
    ...sampleRow
  };
  const normalizedContext = Object.entries(context).reduce((items, [key, item]) => {
    items[String(key).toLowerCase()] = item == null ? '' : String(item);
    return items;
  }, {});

  return String(value || '').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, key) => {
    if (context[key] !== undefined && context[key] !== null) return String(context[key]);
    return normalizedContext[String(key).toLowerCase()] ?? match;
  });
};

export default function CreateBroadcast() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const csvInputRef = useRef(null);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [activeButton, setActiveButton] = useState(null);
  const [leads, setLeads] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [whatsapp, setWhatsapp] = useState({});
  const [formData, setFormData] = useState(initialForm);

  const selectedTemplate = templates.find((template) => template._id === formData.templateId);
  const variables = useMemo(() => detectVariables(selectedTemplate?.body || formData.message), [selectedTemplate?.body, formData.message]);
  const headerType = selectedTemplate?.header?.type || 'none';
  const headerMediaType = getHeaderMediaType(headerType);
  const needsMediaHeader = Boolean(headerMediaType);
  const unsupportedHeader = ['location'].includes(headerType);
  const variablesComplete = variables.every((_, index) => String(formData.templateVariables[index] || '').trim());
  const mediaReady = !needsMediaHeader || Boolean(formData.media?.url && formData.media?.type === headerMediaType);
  const mediaDeliverableReady = !needsMediaHeader || Boolean(formData.media?.whatsappMediaId || isPublicUrl(formData.media?.url));
  const scheduleReady = !formData.scheduledAt || new Date(formData.scheduledAt).getTime() > Date.now();
  const metaReady = Boolean(whatsapp?.isConnected);
  const metaVerified = whatsapp?.businessVerificationStatus === 'verified'
    || whatsapp?.accountReviewStatus === 'APPROVED';

  useEffect(() => {
    bootstrap();
  }, []);

  useEffect(() => {
    if (formData.recipientType === 'selected' && leads.length === 0) {
      fetchLeads();
    }
  }, [formData.recipientType]);

  const bootstrap = async () => {
    setBooting(true);
    try {
      const [templatesResult, whatsappResult] = await Promise.allSettled([
        templateAPI.syncTemplates().catch(() => templateAPI.getTemplates()),
        whatsappAPI.getConfig()
      ]);

      if (templatesResult.status === 'rejected') {
        throw templatesResult.reason;
      }

      setTemplates((templatesResult.value.data.data || []).filter((template) => template.status === 'approved'));
      if (whatsappResult.status === 'fulfilled') {
        setWhatsapp(whatsappResult.value.data.data || {});
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not load broadcast builder');
    } finally {
      setBooting(false);
    }
  };

  const fetchLeads = async () => {
    try {
      const response = await leadAPI.getLeads({ limit: 1000 });
      setLeads(response.data.data || []);
    } catch (error) {
      toast.error('Could not load contacts');
    }
  };

  const renderedMessage = useMemo(() => {
    let text = selectedTemplate?.body || formData.message || 'Select a Meta-approved template to preview your WhatsApp broadcast.';
    variables.forEach((variable, index) => {
      const value = resolvePreviewVariableValue(formData.templateVariables[index] || `Sample ${variable}`, formData);
      text = text.replace(new RegExp(`{{\\s*${variable}\\s*}}`, 'g'), value);
    });
    return text;
  }, [formData, selectedTemplate?.body, variables]);

  const audienceLabel = useMemo(() => {
    if (formData.recipientType === 'selected') return `${formData.selectedLeads.length} selected`;
    if (formData.recipientType === 'csv') return formData.csvRecipients.length ? `${formData.csvRecipients.length} file contacts` : 'CSV/XML required';
    if (formData.recipientType === 'all') return 'All contacts';
    if (formData.recipientType === 'status') return `Status: ${formData.statusFilter}`;
    if (formData.recipientType === 'tag') return formData.tagFilter ? `Tag: ${formData.tagFilter}` : 'Tag required';
    return '-';
  }, [formData]);

  const canTemplateContinue = Boolean(formData.name.trim() && selectedTemplate && formData.message && !unsupportedHeader);
  const canAudienceContinue = validateAudience(false);
  const canSubmit = metaReady && canTemplateContinue && canAudienceContinue && variablesComplete && mediaReady && mediaDeliverableReady && scheduleReady;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const handleTemplateSelect = (template) => {
    const nextVariables = detectVariables(template.body);
    setFormData((current) => ({
      ...current,
      templateId: template._id,
      message: template.body || '',
      type: template.category || current.type,
      media: null,
      templateVariables: nextVariables.map((variable, index) => current.templateVariables[index] || getDefaultVariableValue(variable))
    }));
    setStep(1);
  };

  const updateVariable = (index, value) => {
    setFormData((current) => {
      const next = [...current.templateVariables];
      next[index] = value;
      return { ...current, templateVariables: next };
    });
  };

  const uploadMedia = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const expectedType = headerMediaType || 'image';
    const limit = MEDIA_LIMITS[expectedType] || MEDIA_LIMITS.image;
    if (file.size > limit.bytes) {
      toast.error(`${expectedType.charAt(0).toUpperCase() + expectedType.slice(1)} must be ${limit.label} or less`);
      return;
    }

    const extension = file.name.match(/\.[^.]+$/)?.[0]?.toLowerCase() || '';
    const validType = expectedType === 'image'
      ? ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || ['.jpg', '.jpeg', '.png', '.webp'].includes(extension)
      : expectedType === 'video'
        ? ['video/mp4', 'video/3gpp'].includes(file.type) || ['.mp4', '.3gp', '.3gpp'].includes(extension)
        : Boolean(file.type && !file.type.startsWith('image/') && !file.type.startsWith('video/')) || /\.(pdf|docx?|xlsx?|pptx?|txt|csv)$/i.test(file.name);
    if (!validType) {
      toast.error(`Upload a valid ${expectedType} file for this template header`);
      return;
    }

    const payload = new FormData();
    payload.append('media', file);
    setUploadingImage(true);

    try {
      const response = await broadcastAPI.uploadMedia(payload);
      const media = response.data.data;
      setFormData((current) => ({
        ...current,
        media: {
          type: media.type,
          url: media.publicUrl || media.url,
          localUrl: media.localUrl,
          whatsappMediaId: media.whatsappMediaId,
          storage: media.storage,
          filename: media.filename,
          mimetype: media.mimetype
        }
      }));
      toast.success(`Header ${media.type} added`);
    } catch (error) {
      console.error('Media upload failed:', error);
      toast.error(error.response?.data?.message || error.message || 'Media upload failed');
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  };

  const removeMedia = () => {
    setFormData((current) => ({ ...current, media: null }));
  };

  const uploadCsvAudience = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const { columns, recipients } = getAudienceRowsFromFile(text, file.name, file.type);
      if (!getPhoneColumn(columns)) {
        toast.error('File me Phone, Mobile, ya Number field hona chahiye');
        return;
      }
      if (!recipients.length) {
        toast.error('File has no valid phone rows');
        return;
      }
      setFormData((current) => ({
        ...current,
        templateVariables: variables.map((variable, index) => {
          const currentValue = current.templateVariables[index] || '';
          const defaultValue = getDefaultVariableValue(variable);
          const shouldAutoMap = !currentValue || currentValue === defaultValue || /^Sample\s+/i.test(currentValue);
          if (!shouldAutoMap) return currentValue;
          const column = getVariableColumns(columns)[index];
          return column ? `{{${column}}}` : currentValue || defaultValue;
        }),
        recipientType: 'csv',
        csvRecipients: recipients,
        csvColumns: columns,
        csvFilename: file.name
      }));
      toast.success(`${recipients.length} contacts loaded from ${file.name}`);
    } catch (error) {
      toast.error(error.message || 'File read nahi ho payi');
    } finally {
      event.target.value = '';
    }
  };

  const handleLeadSelect = (leadId) => {
    setFormData((current) => ({
      ...current,
      selectedLeads: current.selectedLeads.includes(leadId)
        ? current.selectedLeads.filter((id) => id !== leadId)
        : [...current.selectedLeads, leadId]
    }));
  };

  const setLeadSelection = (ids) => {
    setFormData((current) => ({ ...current, selectedLeads: ids }));
  };

  const setSchedulePreset = (daysFromNow) => {
    const date = new Date();
    date.setDate(date.getDate() + daysFromNow);
    date.setMinutes(date.getMinutes() + 5);
    setFormData((current) => ({
      ...current,
      scheduledAt: toLocalDateTimeValue(date)
    }));
  };

  function validateAudience(showToast = true) {
    if (formData.recipientType === 'tag' && !formData.tagFilter.trim()) {
      if (showToast) toast.error('Enter a tag for the audience');
      return false;
    }

    if (formData.recipientType === 'selected' && formData.selectedLeads.length === 0) {
      if (showToast) toast.error('Select at least one contact');
      return false;
    }

    if (formData.recipientType === 'csv' && formData.csvRecipients.length === 0) {
      if (showToast) toast.error('Upload CSV/XML audience first');
      return false;
    }

    return true;
  }

  const goToStep = (nextStep) => {
    if (nextStep > 1 && !metaReady) {
      toast.error('Connect Meta WhatsApp before creating broadcasts');
      return;
    }
    if (nextStep > 2 && !canTemplateContinue) {
      toast.error(unsupportedHeader ? 'Location header templates are not supported for broadcast campaigns' : 'Choose an approved Meta template first');
      return;
    }
    if (nextStep > 2 && !variablesComplete) {
      toast.error('Fill every template variable before selecting audience');
      return;
    }
    if (nextStep > 3 && !validateAudience()) return;
    if (nextStep > 4 && !scheduleReady) {
      toast.error('Choose a future schedule time or use manual start');
      return;
    }
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSubmit) {
      toast.error(needsMediaHeader && !formData.media?.url
        ? `Upload a ${headerMediaType} header before creating this broadcast`
        : !mediaDeliverableReady
          ? 'Upload the header media again so WhatsApp can deliver it.'
          : !variablesComplete
            ? 'Fill every template variable before creating this broadcast'
            : !scheduleReady
              ? 'Schedule time must be in the future'
              : 'Complete the broadcast setup first');
      return;
    }

    setLoading(true);
    try {
      await broadcastAPI.createBroadcast({
        name: formData.name,
        message: renderedMessage,
        templateId: formData.templateId,
        templateVariables: formData.templateVariables,
        media: formData.media,
        recipientType: formData.recipientType,
        statusFilter: formData.statusFilter,
        tagFilter: formData.tagFilter,
        recipientIds: formData.selectedLeads,
        csvRecipients: formData.recipientType === 'csv' ? formData.csvRecipients : [],
        scheduledAt: formData.scheduledAt || null,
        type: formData.type
      });
      toast.success('Broadcast campaign created');
      navigate('/broadcast');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to create broadcast');
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const stepMeta = [
    { index: 1, label: 'Template' },
    { index: 2, label: 'Variables' },
    { index: 3, label: 'Audience' },
    { index: 4, label: 'Schedule' },
    { index: 5, label: 'Review' }
  ];
  const stepDone = [
    canTemplateContinue,
    variables.length === 0 || formData.templateVariables.every(Boolean),
    canAudienceContinue,
    Boolean(formData.scheduledAt),
    canSubmit
  ];

  return (
    <div className="broadcast-builder">
      <div className="bb-hero">
        <button type="button" onClick={() => navigate('/broadcast')} className="bb-back" aria-label="Back to broadcasts">
          <ArrowLeftIcon className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <div className="bb-eyebrow"><MegaphoneIcon className="h-4 w-4" /> Meta WhatsApp Marketing</div>
          <h1>Broadcast Campaign Builder</h1>
          <p>Choose an approved template, personalize it, pick your audience, and schedule or send.</p>
        </div>
        <div className="bb-hero-actions">
          <Link to="/templates" className="bb-ghost"><ShieldCheckIcon className="h-5 w-5" /> Templates</Link>
          <Link to="/whatsapp-setup" className="bb-gold">{metaReady ? 'Meta Connected' : 'Connect Meta'}</Link>
        </div>
      </div>

      <div className="bb-metrics">
        <Metric label="Meta Status" value={metaReady ? 'Connected' : 'Required'} tone={metaReady ? 'green' : 'gold'} />
        <Metric label="Verification" value={metaVerified ? 'Verified' : metaReady ? 'Review' : 'Pending'} />
        <Metric label="Templates" value={templates.length} />
        <Metric label="Audience" value={audienceLabel} />
      </div>

      {!metaReady && (
        <div className="bb-alert">
          <ExclamationTriangleIcon className="h-6 w-6 shrink-0" />
          <div>
            <b>Meta connection required</b>
            <span>Connect your WhatsApp Business account before creating or sending a broadcast campaign.</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bb-layout">
        <main className="bb-main">
          <nav className="bb-steps" aria-label="Broadcast steps">
            {stepMeta.map((item) => (
              <StepButton
                key={item.index}
                index={item.index}
                label={item.label}
                active={step === item.index}
                done={stepDone[item.index - 1]}
                onClick={() => goToStep(item.index)}
              />
            ))}
          </nav>

          <section className="bb-panel">
            {step === 1 && (
              <TemplateStep
                formData={formData}
                templates={templates}
                selectedTemplate={selectedTemplate}
                headerMediaType={headerMediaType}
                needsMediaHeader={needsMediaHeader}
                unsupportedHeader={unsupportedHeader}
                mediaPublicReady={mediaDeliverableReady}
                uploadingImage={uploadingImage}
                fileInputRef={fileInputRef}
                onChange={handleChange}
                onTemplateSelect={handleTemplateSelect}
                onUploadMedia={uploadMedia}
                onRemoveMedia={removeMedia}
                onNext={() => goToStep(2)}
                disabled={!metaReady}
              />
            )}

            {step === 2 && (
              <VariableStep
                variables={variables}
                variablesComplete={variablesComplete}
                values={formData.templateVariables}
                formData={formData}
                csvInputRef={csvInputRef}
                onUpdate={updateVariable}
                onCsvUpload={uploadCsvAudience}
                onBack={() => goToStep(1)}
                onNext={() => goToStep(3)}
              />
            )}

            {step === 3 && (
              <AudienceStep
                formData={formData}
                leads={leads}
                csvInputRef={csvInputRef}
                onChange={handleChange}
                onLeadSelect={handleLeadSelect}
                onSelectMany={setLeadSelection}
                onCsvUpload={uploadCsvAudience}
                onBack={() => goToStep(2)}
                onNext={() => goToStep(4)}
              />
            )}

            {step === 4 && (
              <ScheduleStep
                formData={formData}
                onChange={handleChange}
                setSchedulePreset={setSchedulePreset}
                setFormData={setFormData}
                scheduleReady={scheduleReady}
                onBack={() => goToStep(3)}
                onNext={() => goToStep(5)}
              />
            )}

            {step === 5 && (
              <ReviewStep
                formData={formData}
                selectedTemplate={selectedTemplate}
                audienceLabel={audienceLabel}
                headerType={headerType}
                loading={loading}
                canSubmit={canSubmit}
                onBack={() => goToStep(4)}
              />
            )}
          </section>
        </main>

        <aside className="bb-preview-wrap">
          <PhonePreview
            whatsapp={whatsapp}
            template={selectedTemplate}
            message={renderedMessage}
            media={formData.media}
            activeButton={activeButton}
            setActiveButton={setActiveButton}
          />
        </aside>
      </form>

      <style>{`
        .broadcast-builder { min-height: 100vh; color: #0f172a; }
        .broadcast-builder, .bb-layout, .bb-main, .bb-panel { max-width: 100%; min-width: 0; }
        .broadcast-builder { overflow-x: hidden; }
        .broadcast-builder *, .broadcast-builder *::before, .broadcast-builder *::after { box-sizing: border-box; }
        .broadcast-builder button { font-family: inherit; }
        .broadcast-builder button:focus-visible, .broadcast-builder a:focus-visible, .broadcast-builder input:focus-visible, .broadcast-builder select:focus-visible { outline: 3px solid rgba(37,211,102,.45); outline-offset: 2px; }
        .broadcast-builder h1, .broadcast-builder h2, .broadcast-builder h3 { letter-spacing: -.01em; }

        .bb-hero { position: relative; overflow: hidden; border-radius: 22px; padding: 22px 24px; display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: 16px; align-items: start; background: radial-gradient(circle at 88% 10%, rgba(255,218,121,.18), transparent 28%), linear-gradient(135deg,#075E54 0%,#128C7E 100%); color: #fff; box-shadow: 0 18px 44px rgba(7,94,84,.18); }
        .bb-hero::after { content: ""; position: absolute; right: -110px; bottom: -150px; width: 340px; height: 340px; border-radius: 999px; background: radial-gradient(circle, rgba(255,218,121,.32), rgba(37,211,102,.14), transparent 68%); pointer-events: none; }
        .bb-back, .bb-ghost, .bb-gold, .bb-action, .bb-soft, .bb-danger, .bb-template-card, .bb-audience-card, .bb-step, .bb-cta-btn, .bb-chip-btn, .bb-uploader-btn { transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease, background .18s ease, color .18s ease; }
        .bb-back { position: relative; z-index: 1; width: 44px; height: 44px; border: 1px solid rgba(255,255,255,.18); border-radius: 14px; background: rgba(255,255,255,.1); color: #fff; display: grid; place-items: center; cursor: pointer; }
        .bb-back:hover { background: rgba(255,255,255,.2); }
        .bb-eyebrow { display: inline-flex; align-items: center; gap: 8px; border: 1px solid rgba(255,218,121,.35); border-radius: 999px; padding: 6px 11px; background: rgba(255,255,255,.1); color: #ffda79; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: .06em; }
        .bb-hero h1 { margin: 14px 0 0; font-size: 30px; line-height: 1.08; }
        .bb-hero p { margin: 8px 0 0; max-width: 680px; color: rgba(255,255,255,.82); font-size: 14px; line-height: 1.6; }
        .bb-hero-actions { position: relative; z-index: 1; display: flex; gap: 10px; flex-wrap: wrap; justify-content: flex-end; }
        .bb-ghost, .bb-gold { min-height: 44px; border-radius: 14px; padding: 0 16px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-weight: 800; font-size: 13px; text-decoration: none; white-space: nowrap; }
        .bb-ghost { border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.1); color: #fff; }
        .bb-ghost:hover { background: rgba(255,255,255,.18); }
        .bb-gold { border: 1px solid rgba(255,218,121,.7); background: #ffda79; color: #075E54; box-shadow: 0 12px 26px rgba(255,218,121,.2); }
        .bb-gold:hover { transform: translateY(-1px); }

        .bb-metrics { margin-top: 14px; display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 12px; }
        .bb-metric, .bb-panel, .bb-analytics, .bb-phone-shell { border: 1px solid #e2e8f0; background: #fff; box-shadow: 0 12px 30px rgba(15,43,99,.06); }
        .bb-metric { border-radius: 16px; padding: 14px; min-width: 0; }
        .bb-metric span { display: block; color: #64748b; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: .05em; }
        .bb-metric b { display: block; margin-top: 6px; color: #075E54; font-size: 16px; overflow-wrap: anywhere; }
        .bb-metric.green b { color: #16a34a; }
        .bb-metric.gold b { color: #b7791f; }

        .bb-alert { margin-top: 14px; border: 1px solid rgba(255,218,121,.8); border-radius: 16px; background: #fff7df; color: #7c4a03; padding: 14px 16px; display: flex; gap: 12px; align-items: flex-start; }
        .bb-alert b, .bb-alert span { display: block; }
        .bb-alert b { font-size: 14px; }
        .bb-alert span { margin-top: 3px; font-size: 13px; color: #8a5a10; line-height: 1.5; }

        .bb-layout { margin-top: 16px; display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
        .bb-main { display: grid; gap: 14px; }
        .bb-steps { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 8px; }
        .bb-step { display: flex; align-items: center; gap: 10px; border: 1px solid #dbe4ef; border-radius: 14px; background: #fff; padding: 10px 12px; min-height: 54px; text-align: left; cursor: pointer; min-width: 0; }
        .bb-step:hover { border-color: #a7f3d0; }
        .bb-step-num { flex: 0 0 28px; width: 28px; height: 28px; border-radius: 999px; display: grid; place-items: center; background: #eef2f7; color: #475569; font-size: 12px; font-weight: 900; }
        .bb-step-text { min-width: 0; }
        .bb-step-text b { display: block; color: #075E54; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bb-step-text span { display: block; margin-top: 2px; color: #64748b; font-size: 10px; font-weight: 800; }
        .bb-step.is-active { border-color: #25D366; background: #f0fdf4; box-shadow: 0 10px 24px rgba(37,211,102,.14); }
        .bb-step.is-active .bb-step-num { background: #25D366; color: #fff; }
        .bb-step.is-done .bb-step-num { background: #075E54; color: #fff; }

        .bb-panel { border-radius: 20px; padding: 20px; overflow: hidden; }
        .bb-section-head { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; margin-bottom: 16px; }
        .bb-section-head h2 { margin: 0; color: #075E54; font-size: 20px; }
        .bb-section-head p { margin: 4px 0 0; color: #64748b; font-size: 13px; line-height: 1.5; }
        .bb-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
        .bb-template-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; max-height: 420px; overflow-y: auto; padding: 2px 4px 2px 0; overscroll-behavior: contain; }
        .bb-template-grid::-webkit-scrollbar, .bb-leads::-webkit-scrollbar, .bb-chat::-webkit-scrollbar { width: 5px; }
        .bb-template-grid::-webkit-scrollbar-thumb, .bb-leads::-webkit-scrollbar-thumb, .bb-chat::-webkit-scrollbar-thumb { background: rgba(15,43,99,.22); border-radius: 999px; }
        .bb-search { position: relative; display: block; margin-bottom: 12px; }
        .bb-search svg { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 18px; height: 18px; color: #94a3b8; pointer-events: none; }
        .bb-search input { width: 100%; min-height: 44px; border: 1px solid #dbe4ef; border-radius: 14px; background: #fff; padding: 0 12px 0 38px; color: #0f172a; font-size: 14px; outline: none; }
        .bb-search input:focus { border-color: #25D366; box-shadow: 0 0 0 3px rgba(37,211,102,.13); }
        .bb-template-card { position: relative; border: 1px solid #dbe4ef; border-radius: 16px; background: linear-gradient(180deg,#fff,#f8fafc); padding: 14px; cursor: pointer; text-align: left; min-width: 0; }
        .bb-template-card:hover { border-color: #a7f3d0; }
        .bb-template-card.is-selected { border-color: #25D366; background: linear-gradient(135deg,#ecfdf5,#fff); box-shadow: 0 14px 28px rgba(37,211,102,.15); }
        .bb-template-card h3 { margin: 0; padding-right: 26px; color: #075E54; font-size: 15px; overflow-wrap: anywhere; }
        .bb-template-card p { margin: 8px 0 0; color: #64748b; font-size: 12px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .bb-card-check { position: absolute; top: 12px; right: 12px; width: 22px; height: 22px; border-radius: 999px; display: grid; place-items: center; background: #25D366; color: #fff; box-shadow: 0 6px 14px rgba(37,211,102,.3); }
        .bb-card-check svg { width: 13px; height: 13px; }
        .bb-tags { margin-top: 10px; display: flex; gap: 6px; flex-wrap: wrap; }
        .bb-tags span { border-radius: 999px; background: #ecfdf5; color: #047857; font-size: 10px; font-weight: 900; padding: 4px 8px; text-transform: uppercase; }
        .bb-empty { border: 1px dashed #cbd5e1; border-radius: 16px; padding: 26px 16px; text-align: center; color: #64748b; font-size: 13px; font-weight: 700; }
        .bb-empty svg { width: 32px; height: 32px; margin: 0 auto 8px; color: #94a3b8; }

        .bb-field { display: block; min-width: 0; }
        .bb-field > span { display: block; margin-bottom: 6px; color: #334155; font-size: 12px; font-weight: 900; }
        .bb-field input, .bb-field select { width: 100%; min-height: 46px; border: 1px solid #dbe4ef; border-radius: 14px; background: #fff; padding: 0 13px; color: #0f172a; font-size: 14px; outline: none; }
        .bb-field input:focus, .bb-field select:focus { border-color: #25D366; box-shadow: 0 0 0 3px rgba(37,211,102,.13); }

        .bb-image-uploader { border: 1.5px dashed #8db3de; border-radius: 18px; background: linear-gradient(135deg,#f8fbff,#fff8e6); padding: 16px; display: flex; align-items: center; justify-content: space-between; gap: 14px; }
        .bb-image-preview { width: 120px; height: 88px; border-radius: 14px; overflow: hidden; background: #e2e8f0; flex: 0 0 auto; display: grid; place-items: center; color: #128C7E; }
        .bb-image-preview img { width: 100%; height: 100%; object-fit: cover; }
        .bb-image-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .bb-uploader-btn { border-radius: 14px; min-height: 44px; padding: 0 15px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-weight: 800; font-size: 13px; cursor: pointer; }
        .bb-action, .bb-soft, .bb-danger { border-radius: 14px; min-height: 46px; padding: 0 16px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-weight: 800; font-size: 13px; cursor: pointer; white-space: nowrap; }
        .bb-uploader-btn.bb-action { border: 1px solid #ffda79; background: #ffda79; color: #075E54; }
        .bb-action { border: 1px solid #ffda79; background: #ffda79; color: #075E54; }
        .bb-action:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 12px 24px rgba(255,218,121,.28); }
        .bb-soft { border: 1px solid #dbe4ef; background: #fff; color: #075E54; }
        .bb-soft:hover:not(:disabled) { border-color: #a7f3d0; background: #f0fdf4; }
        .bb-danger { border: 1px solid #fecdd3; background: #fff1f2; color: #be123c; }
        .bb-danger:hover:not(:disabled) { background: #ffe4e6; }
        .bb-action:disabled, .bb-soft:disabled, .bb-danger:disabled, .bb-uploader-btn:disabled { opacity: .5; cursor: not-allowed; transform: none; box-shadow: none; }
        .bb-nav { margin-top: 18px; display: flex; justify-content: space-between; gap: 10px; }
        .bb-nav > * { min-width: 120px; }

        .bb-variable-list { display: grid; gap: 12px; }
        .bb-csv-map { margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; gap: 14px; border: 1px solid #dbe4ef; border-radius: 16px; padding: 14px; background: linear-gradient(135deg,#f8fafc,#ffffff); }
        .bb-csv-map span, .bb-column-bank span, .bb-sample-value span { display: block; color: #64748b; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: .05em; }
        .bb-csv-map b { display: block; margin-top: 4px; color: #075E54; font-size: 14px; overflow-wrap: anywhere; }
        .bb-csv-map p { margin: 4px 0 0; color: #64748b; font-size: 12px; line-height: 1.45; }
        .bb-column-bank { margin-bottom: 14px; border: 1px solid #dbe4ef; border-radius: 16px; padding: 12px; background: #f8fafc; }
        .bb-column-bank div, .bb-map-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 9px; }
        .bb-column-bank code { border: 1px solid #cbd5e1; border-radius: 999px; background: #fff; color: #075E54; padding: 6px 9px; font-size: 12px; font-weight: 900; }
        .bb-variable-row { display: grid; grid-template-columns: 84px minmax(0, 1fr) 150px; gap: 12px; align-items: start; border: 1px solid #dbe4ef; border-radius: 16px; padding: 12px; background: #f8fafc; }
        .bb-variable-row > code { display: inline-flex; align-items: center; min-height: 46px; color: #075E54; font-weight: 900; font-size: 13px; overflow-wrap: anywhere; }
        .bb-map-actions button { border: 1px solid #dbe4ef; border-radius: 999px; background: #fff; color: #075E54; padding: 6px 9px; font-size: 11px; font-weight: 900; cursor: pointer; }
        .bb-map-actions button:hover { border-color: #25D366; background: #ecfdf5; color: #047857; }
        .bb-sample-value { min-width: 0; border: 1px dashed #cbd5e1; border-radius: 14px; padding: 10px; background: #fff; }
        .bb-sample-value b { display: block; margin-top: 4px; color: #075E54; font-size: 12px; line-height: 1.35; overflow-wrap: anywhere; }

        .bb-audience-grid { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 10px; }
        .bb-audience-card { position: relative; border: 1px solid #dbe4ef; border-radius: 16px; background: #fff; padding: 14px; cursor: pointer; min-width: 0; }
        .bb-audience-card:hover { border-color: #a7f3d0; }
        .bb-audience-card.is-selected { border-color: #25D366; background: #ecfdf5; box-shadow: 0 10px 22px rgba(37,211,102,.12); }
        .bb-audience-card b { display: block; padding-right: 22px; color: #075E54; font-size: 14px; }
        .bb-audience-card span { display: block; margin-top: 5px; color: #64748b; font-size: 11px; line-height: 1.4; }
        .bb-audience-card .bb-card-check { top: 10px; right: 10px; width: 20px; height: 20px; }
        .bb-leads-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
        .bb-leads-tools .bb-search { flex: 1 1 220px; margin-bottom: 0; }
        .bb-leads-tools .bb-soft { min-height: 44px; padding: 0 12px; font-size: 12px; }
        .bb-leads-count { border-radius: 999px; background: #ecfdf5; color: #075E54; padding: 6px 10px; font-size: 11px; font-weight: 900; white-space: nowrap; }
        .bb-leads { max-height: 300px; overflow-y: auto; border: 1px solid #dbe4ef; border-radius: 16px; overscroll-behavior: contain; }
        .bb-lead { display: flex; align-items: center; gap: 10px; padding: 12px; border-bottom: 1px solid #eef2f7; cursor: pointer; }
        .bb-lead:hover { background: #f8fafc; }
        .bb-lead:last-child { border-bottom: 0; }
        .bb-lead input { width: 18px; height: 18px; flex: 0 0 18px; accent-color: #075E54; }
        .bb-lead p { margin: 0; }
        .bb-lead .bb-lead-name { font-weight: 800; color: #075E54; font-size: 14px; overflow-wrap: anywhere; }
        .bb-lead .bb-lead-phone { margin-top: 2px; color: #64748b; font-size: 12px; }
        .bb-leads-empty { padding: 24px 14px; text-align: center; color: #64748b; font-size: 13px; font-weight: 700; }

        .bb-review-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
        .bb-preview-wrap { position: sticky; top: 22px; display: grid; gap: 16px; min-width: 0; }
        .bb-phone-shell { border-radius: 22px; padding: 16px; }
        .bb-phone { width: 280px; height: 606px; margin: 0 auto; border-radius: 40px; background: #07111f; padding: 7px; box-shadow: 0 24px 54px rgba(15,43,99,.22); }
        .bb-phone-screen { height: 100%; border-radius: 33px; overflow: hidden; background: #ece5dd; display: flex; flex-direction: column; position: relative; }
        .bb-notch { position: absolute; top: 7px; left: 50%; transform: translateX(-50%); width: 76px; height: 15px; border-radius: 999px; background: #07111f; z-index: 2; }
        .bb-wa-top { height: 76px; flex: 0 0 76px; background: #075e54; padding: 28px 12px 9px; display: flex; gap: 8px; align-items: center; color: #fff; }
        .bb-avatar { width: 30px; height: 30px; border-radius: 999px; background: #25D366; color: #063b2f; display: grid; place-items: center; font-weight: 950; font-size: 12px; }
        .bb-chat { flex: 1; min-height: 0; overflow-y: auto; padding: 10px; background: radial-gradient(circle at top left,rgba(255,255,255,.55),transparent 30%), #ece5dd; overscroll-behavior: contain; }
        .bb-date { width: max-content; margin: 0 auto 10px; border-radius: 999px; background: rgba(255,255,255,.75); color: #64748b; padding: 4px 9px; font-size: 10px; font-weight: 900; }
        .bb-bubble { width: calc(100% - 8px); max-width: 94%; background: #fff; border-radius: 15px 15px 15px 5px; overflow: hidden; box-shadow: 0 4px 10px rgba(0,0,0,.07); }
        .bb-bubble img { width: 100%; aspect-ratio: 1.91 / 1; max-height: 158px; object-fit: cover; display: block; }
        .bb-header-placeholder { aspect-ratio: 1.91 / 1; min-height: 112px; display: grid; place-items: center; background: #f1f5f9; color: #64748b; font-size: 12px; font-weight: 900; }
        .bb-bubble-body { padding: 10px 12px 4px; white-space: pre-wrap; font-size: 12px; line-height: 1.55; color: #1f2937; overflow-wrap: break-word; word-break: normal; }
        .bb-footer { padding: 2px 12px; color: #94a3b8; font-size: 10px; }
        .bb-time { padding: 0 12px 8px; text-align: right; color: #94a3b8; font-size: 9px; }
        .bb-cta-btn { border-top: 1px solid #eef2f7; width: 100%; min-height: 38px; background: #fff; color: #128c7e; font-size: 12px; font-weight: 900; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; }
        .bb-cta-btn:hover { background: #f0fdf4; }
        .bb-cta-btn.is-active { background: #ecfdf5; color: #075e54; }
        .bb-compose { height: 42px; flex: 0 0 42px; background: #f8fafc; padding: 7px 9px; display: flex; gap: 8px; align-items: center; }
        .bb-compose span { flex: 1; border-radius: 999px; background: #fff; color: #94a3b8; padding: 7px 11px; font-size: 11px; }
        .bb-send { width: 28px; height: 28px; border-radius: 999px; border: 0; background: #25D366; color: #fff; }

        .bb-analytics { border-radius: 20px; padding: 16px; }
        .bb-analytics h3 { margin: 0; color: #075E54; font-size: 16px; }
        .bb-analytics-grid { margin-top: 12px; display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
        .bb-mini, .bb-info { border: 1px solid #dbe4ef; border-radius: 14px; background: #f8fafc; padding: 12px; min-width: 0; }
        .bb-mini svg { width: 20px; height: 20px; color: #128C7E; }
        .bb-mini span, .bb-info span { display: block; margin-top: 6px; color: #64748b; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: .05em; }
        .bb-mini b, .bb-info b { display: block; margin-top: 3px; color: #075E54; font-size: 13px; overflow-wrap: anywhere; }
        .bb-info.bb-info-stack { margin-top: 12px; }
        .bb-strong { color: #075E54; font-weight: 800; }

        @media (max-width: 1180px) {
          .bb-layout { grid-template-columns: minmax(0,1fr); }
          .bb-preview-wrap { position: static; }
          .bb-phone { width: min(280px, 100%); }
        }
        @media (max-width: 900px) {
          .bb-metrics { grid-template-columns: repeat(2, minmax(0,1fr)); }
        }
        @media (max-width: 760px) {
          .bb-hero { grid-template-columns: auto minmax(0,1fr); padding: 18px; gap: 12px; }
          .bb-hero-actions { grid-column: 1 / -1; justify-content: stretch; }
          .bb-hero-actions > a { flex: 1 1 0; }
          .bb-hero h1 { font-size: 24px; }
          .bb-hero p { font-size: 13px; }
          .bb-steps { display: flex; gap: 8px; overflow-x: auto; padding: 2px 2px 6px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
          .bb-steps::-webkit-scrollbar { display: none; }
          .bb-step { flex: 0 0 auto; min-width: 132px; }
          .bb-panel { padding: 16px; border-radius: 18px; }
          .bb-grid, .bb-review-grid { grid-template-columns: minmax(0,1fr); }
          .bb-audience-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
          .bb-audience-card:last-child:nth-child(odd) { grid-column: 1 / -1; }
          .bb-template-grid { grid-template-columns: minmax(0,1fr); max-height: none; overflow: visible; padding-right: 0; }
          .bb-variable-row { grid-template-columns: minmax(0,1fr); }
          .bb-variable-row > code { min-height: 0; }
          .bb-section-head { flex-direction: column; }
          .bb-section-head h2 { font-size: 18px; }
          .bb-phone-shell { padding: 12px; border-radius: 18px; }
          .bb-phone { width: min(270px, 100%); height: 580px; }
          .bb-nav { flex-direction: column; }
          .bb-nav > * { width: 100%; min-width: 0; }
          .bb-leads { max-height: 340px; }
        }
        @media (max-width: 480px) {
          .bb-hero { padding: 16px; }
          .bb-hero h1 { font-size: 22px; }
          .bb-metrics { gap: 8px; }
          .bb-metric { padding: 12px; }
          .bb-metric b { font-size: 15px; }
          .bb-audience-grid { grid-template-columns: minmax(0,1fr); }
          .bb-image-uploader { flex-direction: column; align-items: stretch; }
          .bb-image-preview { width: 100%; height: 120px; }
          .bb-image-actions > * { flex: 1 1 0; }
          .bb-analytics-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
        }
      `}</style>
    </div>
  );
}

function TemplateStep({ formData, templates, selectedTemplate, headerMediaType, needsMediaHeader, unsupportedHeader, mediaPublicReady, uploadingImage, fileInputRef, onChange, onTemplateSelect, onUploadMedia, onRemoveMedia, onNext, disabled }) {
  const [query, setQuery] = useState('');
  const templateStepReady = formData.name.trim()
    && selectedTemplate
    && !unsupportedHeader
    && (!needsMediaHeader || (formData.media?.url && formData.media?.type === headerMediaType && mediaPublicReady));
  const MediaIcon = headerMediaType === 'document' ? DocumentArrowUpIcon : PhotoIcon;
  const normalizedQuery = query.trim().toLowerCase();
  const filteredTemplates = templates.filter((template) => {
    if (!normalizedQuery) return true;
    return [template.name, template.body, template.category]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedQuery));
  });

  return (
    <div>
      <SectionHead title="Template Selection" copy="Choose an approved Meta template and configure its campaign name." />
      <div className="bb-grid">
        <label className="bb-field">
          <span>Campaign Name</span>
          <input name="name" value={formData.name} onChange={onChange} placeholder="Admission follow-up campaign" disabled={disabled} />
        </label>
        <label className="bb-field">
          <span>Campaign Type</span>
          <select name="type" value={formData.type} onChange={onChange} disabled={disabled}>
            <option value="marketing">Marketing</option>
            <option value="utility">Utility</option>
            <option value="authentication">Authentication</option>
          </select>
        </label>
      </div>
      {templates.length > 0 && (
        <div className="mt-4">
          <label className="bb-search">
            <MagnifyingGlassIcon />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${templates.length} approved templates...`}
              aria-label="Search templates"
            />
          </label>
        </div>
      )}
      <div className="bb-template-grid">
        {filteredTemplates.map((template) => {
          const selected = selectedTemplate?._id === template._id;
          return (
            <button
              key={template._id}
              type="button"
              className={`bb-template-card ${selected ? 'is-selected' : ''}`}
              onClick={() => onTemplateSelect(template)}
              disabled={disabled}
              aria-pressed={selected}
            >
              {selected && (
                <span className="bb-card-check"><CheckCircleIcon className="h-4 w-4" /></span>
              )}
              <h3>{template.name}</h3>
              <p>{template.body}</p>
              <div className="bb-tags">
                <span>{template.category}</span>
                <span>{template.language || 'en_US'}</span>
                <span>Header: {template.header?.type || 'none'}</span>
                {!!template.buttons?.length && <span>{template.buttons.length} CTA</span>}
              </div>
            </button>
          );
        })}
        {templates.length === 0 && <div className="bb-alert"><ExclamationTriangleIcon className="h-6 w-6 shrink-0" /><div><b>No approved templates</b><span>Approve templates in Meta before creating campaigns.</span></div></div>}
        {templates.length > 0 && filteredTemplates.length === 0 && (
          <div className="bb-empty"><MagnifyingGlassIcon className="h-8 w-8" />No templates match "{query}".</div>
        )}
      </div>

      {selectedTemplate && (
        <div className="mt-4">
          <div className="bb-info">
            <span>Selected template body</span>
            <b>{selectedTemplate.body}</b>
          </div>
        </div>
      )}

      {unsupportedHeader && (
        <div className="bb-alert mt-4">
          <ExclamationTriangleIcon className="h-6 w-6" />
          <div>
            <b>Unsupported broadcast header</b>
            <span>Location header templates are not supported for broadcast campaigns.</span>
          </div>
        </div>
      )}

      {needsMediaHeader && (
        <div className="mt-4">
          <input ref={fileInputRef} type="file" accept={MEDIA_ACCEPT_BY_TYPE[headerMediaType]} onChange={onUploadMedia} className="hidden" />
          <div className="bb-image-uploader">
            <div className="bb-image-preview">
              {headerMediaType === 'image' && formData.media?.url ? <img src={formData.media.url} alt="Header" /> : <MediaIcon className="h-9 w-9" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="bb-strong">{headerMediaType.charAt(0).toUpperCase() + headerMediaType.slice(1)} header required</p>
              <p className="mt-1 text-sm text-slate-500">Upload the {headerMediaType} that Meta will send in the template header.</p>
              {formData.media?.filename && <p className="mt-1 text-xs font-bold text-emerald-700">{formData.media.filename}</p>}
              {formData.media?.url && formData.media?.type !== headerMediaType && <p className="mt-1 text-xs font-bold text-rose-700">Upload a {headerMediaType} file for this template.</p>}
              {formData.media?.url && !mediaPublicReady && <p className="mt-1 text-xs font-bold text-rose-700">Upload the media again so WhatsApp can deliver it.</p>}
            </div>
            <div className="bb-image-actions">
              <button type="button" className="bb-action" onClick={() => fileInputRef.current?.click()} disabled={uploadingImage}>
                {uploadingImage ? <ArrowPathIcon className="h-5 w-5 animate-spin" /> : <MediaIcon className="h-5 w-5" />}
                {formData.media?.url ? 'Change' : 'Upload'}
              </button>
              {formData.media?.url && <button type="button" className="bb-danger" onClick={onRemoveMedia}><XMarkIcon className="h-5 w-5" /> Remove</button>}
            </div>
          </div>
        </div>
      )}

      <NavActions onNext={onNext} nextLabel="Configure Variables" disabled={disabled || !templateStepReady} />
    </div>
  );
}

function VariableStep({ variables, variablesComplete, values, formData, csvInputRef, onUpdate, onCsvUpload, onBack, onNext }) {
  const variableColumns = getVariableColumns(formData.csvColumns);
  const sampleRow = formData.csvRecipients?.[0] || {};
  const samplePhone = sampleRow[getPhoneColumn(formData.csvColumns)] || getRowPhoneValue(sampleRow) || '-';

  return (
    <div>
      <SectionHead title="Dynamic Variables" copy="Personalize Meta template placeholders before targeting your audience." />
      <input ref={csvInputRef} type="file" accept=".csv,.xml,text/csv,text/xml,application/xml" onChange={onCsvUpload} className="hidden" />
      <div className="bb-csv-map">
        <div className="min-w-0">
          <span>CSV/XML Variable Source</span>
          <b>{formData.csvFilename || 'Upload CSV or XML to map row-wise variables'}</b>
          <p>{formData.csvRecipients.length ? `${formData.csvRecipients.length} recipients loaded. First number: ${samplePhone}` : 'CSV/XML fields can be used as {{ColumnName}} in template variables.'}</p>
        </div>
        <button type="button" className="bb-soft shrink-0" onClick={() => csvInputRef.current?.click()}>
          <DocumentArrowUpIcon className="h-5 w-5" />
          {formData.csvRecipients.length ? 'Change File' : 'Upload File'}
        </button>
      </div>
      {!!variableColumns.length && (
        <div className="bb-column-bank">
          <span>Available columns</span>
          <div>
            {variableColumns.map((column) => (
              <code key={column}>{`{{${column}}}`}</code>
            ))}
          </div>
        </div>
      )}
      {variables.length === 0 ? (
        <div className="bb-info"><span>Variables</span><b>This template has no dynamic body variables.</b></div>
      ) : (
        <div className="bb-variable-list">
          {variables.map((variable, index) => (
            <div className="bb-variable-row" key={variable}>
              <code>{`{{${variable}}}`}</code>
              <label className="bb-field">
                <span>Value</span>
                <input value={values[index] || ''} onChange={(event) => onUpdate(index, event.target.value)} placeholder={getDefaultVariableValue(variable)} />
                {!!variableColumns.length && (
                  <div className="bb-map-actions">
                    {variableColumns.map((column) => (
                      <button type="button" key={column} onClick={() => onUpdate(index, `{{${column}}}`)}>
                        {column}
                      </button>
                    ))}
                  </div>
                )}
              </label>
              <div className="bb-sample-value">
                <span>First row</span>
                <b>{resolvePreviewVariableValue(values[index] || getDefaultVariableValue(variable), formData) || '-'}</b>
              </div>
            </div>
          ))}
        </div>
      )}
      <NavActions onBack={onBack} onNext={onNext} nextLabel="Select Audience" disabled={!variablesComplete} />
    </div>
  );
}

function AudienceStep({ formData, leads, csvInputRef, onChange, onLeadSelect, onSelectMany, onCsvUpload, onBack, onNext }) {
  const [leadQuery, setLeadQuery] = useState('');
  const types = [
    { value: 'status', label: 'By Status', detail: 'Best for lead follow-ups' },
    { value: 'selected', label: 'Selected', detail: 'Choose exact contacts' },
    { value: 'csv', label: 'CSV/XML Upload', detail: 'Use row-wise variables' },
    { value: 'tag', label: 'By Tag', detail: 'Target imported segments' },
    { value: 'all', label: 'All Contacts', detail: 'Full database blast' }
  ];
  const normalizedLeadQuery = leadQuery.trim().toLowerCase();
  const filteredLeads = leads.filter((lead) => {
    if (!normalizedLeadQuery) return true;
    return [lead.name, lead.phone]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedLeadQuery));
  });
  const selectedCount = formData.selectedLeads.length;
  const allFilteredSelected = filteredLeads.length > 0
    && filteredLeads.every((lead) => formData.selectedLeads.includes(lead._id));

  return (
    <div>
      <SectionHead title="Audience Targeting" copy="Build focused recipient groups for higher-quality campaign delivery." />
      <div className="bb-audience-grid" role="radiogroup" aria-label="Audience type">
        {types.map((type) => {
          const selected = formData.recipientType === type.value;
          return (
            <label key={type.value} className={`bb-audience-card ${selected ? 'is-selected' : ''}`}>
              <input type="radio" name="recipientType" value={type.value} checked={selected} onChange={onChange} className="hidden" />
              {selected && (
                <span className="bb-card-check"><CheckCircleIcon className="h-4 w-4" /></span>
              )}
              <b>{type.label}</b>
              <span>{type.detail}</span>
            </label>
          );
        })}
      </div>
      <div className="mt-4">
        {formData.recipientType === 'status' && (
          <label className="bb-field">
            <span>Lead Status</span>
            <select name="statusFilter" value={formData.statusFilter} onChange={onChange}>
              <option value="new">New</option>
              <option value="interested">Interested</option>
              <option value="pending">Pending</option>
              <option value="converted">Converted</option>
            </select>
          </label>
        )}
        {formData.recipientType === 'tag' && (
          <label className="bb-field">
            <span>Tag</span>
            <input name="tagFilter" value={formData.tagFilter} onChange={onChange} placeholder="parent, admission, grade_10" />
          </label>
        )}
        {formData.recipientType === 'csv' && (
          <div>
            <input ref={csvInputRef} type="file" accept=".csv,.xml,text/csv,text/xml,application/xml" onChange={onCsvUpload} className="hidden" />
            <div className="bb-image-uploader">
              <div className="bb-image-preview">
                <DocumentArrowUpIcon className="h-9 w-9" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="bb-strong">{formData.csvFilename || 'Upload CSV/XML audience'}</p>
                <p className="mt-1 text-sm text-slate-500">Phone/Mobile/Number field se recipient banega. Baaki fields variables ke liye available rahenge.</p>
                {!!formData.csvColumns.length && (
                  <p className="mt-1 text-xs font-bold text-emerald-700">
                    {formData.csvRecipients.length} rows: {formData.csvColumns.join(', ')}
                  </p>
                )}
              </div>
              <button type="button" className="bb-action shrink-0" onClick={() => csvInputRef.current?.click()}>
                <DocumentArrowUpIcon className="h-5 w-5" />
                {formData.csvRecipients.length ? 'Change File' : 'Upload File'}
              </button>
            </div>
            {!!formData.csvColumns.length && (
              <div className="bb-info mt-4">
                <span>Use In Variables</span>
                <b>{getVariableColumns(formData.csvColumns).map((column) => `{{${column}}}`).join('  ') || 'No variable columns found'}</b>
              </div>
            )}
          </div>
        )}
        {formData.recipientType === 'selected' && (
          <div>
            <div className="bb-leads-tools">
              <label className="bb-search">
                <MagnifyingGlassIcon />
                <input
                  value={leadQuery}
                  onChange={(event) => setLeadQuery(event.target.value)}
                  placeholder="Search contacts by name or phone..."
                  aria-label="Search contacts"
                />
              </label>
              <button
                type="button"
                className="bb-soft"
                disabled={!filteredLeads.length}
                onClick={() => onSelectMany(Array.from(new Set([
                  ...formData.selectedLeads,
                  ...filteredLeads.map((lead) => lead._id)
                ])))}
              >
                {allFilteredSelected ? 'Selected all' : 'Select all'}
              </button>
              <button
                type="button"
                className="bb-soft"
                disabled={!selectedCount}
                onClick={() => onSelectMany([])}
              >
                Clear
              </button>
              <span className="bb-leads-count">{selectedCount} selected</span>
            </div>
            <div className="bb-leads">
              {leads.length === 0 ? (
                <div className="bb-leads-empty">No contacts found.</div>
              ) : filteredLeads.length === 0 ? (
                <div className="bb-leads-empty">No contacts match "{leadQuery}".</div>
              ) : filteredLeads.map((lead) => (
                <label key={lead._id} className="bb-lead">
                  <input type="checkbox" checked={formData.selectedLeads.includes(lead._id)} onChange={() => onLeadSelect(lead._id)} />
                  <div className="min-w-0">
                    <p className="bb-lead-name">{lead.name}</p>
                    <p className="bb-lead-phone">{lead.phone}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
      <NavActions onBack={onBack} onNext={onNext} nextLabel="Schedule Campaign" />
    </div>
  );
}

function ScheduleStep({ formData, onChange, setSchedulePreset, setFormData, scheduleReady, onBack, onNext }) {
  return (
    <div>
      <SectionHead title="Broadcast Scheduling" copy="Create a draft for manual start or schedule the campaign for a future slot." />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="bb-soft" onClick={() => setSchedulePreset(0)}>Today</button>
        <button type="button" className="bb-soft" onClick={() => setSchedulePreset(1)}>Tomorrow</button>
        <button type="button" className="bb-soft" onClick={() => setFormData((current) => ({ ...current, scheduledAt: '' }))}>Manual start</button>
      </div>
      <label className="bb-field mt-4">
        <span>Scheduled Date & Time</span>
        <input type="datetime-local" name="scheduledAt" value={formData.scheduledAt} onChange={onChange} min={toLocalDateTimeValue(new Date())} />
      </label>
      <p className="mt-2 text-xs font-semibold text-slate-500">
        {formData.scheduledAt
          ? `Campaign will start automatically on ${new Date(formData.scheduledAt).toLocaleString()}.`
          : 'Leave blank to save as a draft and start it manually later.'}
      </p>
      {!scheduleReady && <div className="mt-3 text-xs font-bold text-rose-700">Schedule time must be in the future.</div>}
      <NavActions onBack={onBack} onNext={onNext} nextLabel="Review Campaign" disabled={!scheduleReady} />
    </div>
  );
}

function ReviewStep({ formData, selectedTemplate, audienceLabel, headerType, loading, canSubmit, onBack }) {
  return (
    <div>
      <SectionHead title="Campaign Review" copy="Confirm the final Meta campaign setup before creating the broadcast." />
      <div className="bb-review-grid">
        <Info label="Campaign" value={formData.name || '-'} />
        <Info label="Template" value={selectedTemplate?.name || '-'} />
        <Info label="Audience" value={audienceLabel} />
        <Info label="Schedule" value={formData.scheduledAt ? new Date(formData.scheduledAt).toLocaleString() : 'Manual start'} />
      </div>
      <div className="bb-analytics mt-4">
        <h3>Campaign Checks</h3>
        <div className="bb-analytics-grid">
          <MiniStat label="Audience" value={audienceLabel} icon={UsersIcon} />
          <MiniStat label="Mode" value={formData.scheduledAt ? 'Scheduled' : 'Manual'} icon={CalendarDaysIcon} />
          <MiniStat label="CTA" value={selectedTemplate?.buttons?.length || 0} icon={CursorArrowRaysIcon} />
          <MiniStat label="Header" value={headerType} icon={PhotoIcon} />
        </div>
      </div>
      <div className="bb-alert mt-4">
        <CheckCircleIcon className="h-6 w-6 shrink-0" />
        <div><b>Ready to create</b><span>This campaign will use the approved template, configured variables, and selected audience.</span></div>
      </div>
      <div className="bb-nav">
        <button type="button" onClick={onBack} className="bb-soft">Back</button>
        <button type="submit" disabled={loading || !canSubmit} className="bb-action">
          {loading && <ArrowPathIcon className="h-5 w-5 animate-spin" />}
          Create Broadcast
        </button>
      </div>
    </div>
  );
}

function PhonePreview({ whatsapp, template, message, media, activeButton, setActiveButton }) {
  const buttons = template?.buttons || [];
  const headerType = template?.header?.type || 'none';

  return (
    <div className="bb-phone-shell">
      <div className="bb-section-head">
        <div>
          <h2>Mobile Preview</h2>
          <p>See exactly how your message will look in WhatsApp.</p>
        </div>
      </div>
      <div className="bb-phone">
        <div className="bb-phone-screen">
          <div className="bb-notch" />
          <div className="bb-wa-top">
            <div className="bb-avatar">W</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{whatsapp.displayName || 'School WhatsApp'}</p>
              <p className="text-[10px] text-white/70">Business account</p>
            </div>
          </div>
          <div className="bb-chat">
            <div className="bb-date">Today</div>
            <div className="bb-bubble">
              {headerType === 'image' && (media?.url ? <img src={media.url} alt="Header" /> : <div className="bb-header-placeholder">Image header</div>)}
              {headerType === 'video' && <div className="bb-header-placeholder">{media?.filename || 'Video header'}</div>}
              {headerType === 'document' && <div className="bb-header-placeholder">{media?.filename || 'Document header'}</div>}
              {headerType === 'text' && template?.header?.text && <div className="px-3 pt-3 text-sm font-bold text-slate-900">{template.header.text}</div>}
              <div className="bb-bubble-body">{message}</div>
              {template?.footer && <div className="bb-footer">{template.footer}</div>}
              <div className="bb-time">11:42 AM</div>
              {buttons.map((button, index) => (
                <button
                  type="button"
                  key={`${button.text}-${index}`}
                  className={`bb-cta-btn ${activeButton === index ? 'is-active' : ''}`}
                  onClick={() => setActiveButton(index)}
                >
                  {button.type === 'url' && <LinkIcon className="h-4 w-4" />}
                  {button.text || 'Button'}
                </button>
              ))}
            </div>
          </div>
          <div className="bb-compose"><span>Message</span><button type="button" className="bb-send">{'>'}</button></div>
        </div>
      </div>
    </div>
  );
}

function SectionHead({ title, copy }) {
  return (
    <div className="bb-section-head">
      <div><h2>{title}</h2><p>{copy}</p></div>
    </div>
  );
}

function StepButton({ index, label, active, done, onClick }) {
  return (
    <button
      type="button"
      className={`bb-step ${active ? 'is-active' : ''} ${done && !active ? 'is-done' : ''}`}
      onClick={onClick}
      aria-current={active ? 'step' : undefined}
    >
      <span className="bb-step-num">{done && !active ? '\u2713' : index}</span>
      <span className="bb-step-text">
        <b>{label}</b>
        <span>{active ? 'Editing' : done ? 'Complete' : 'Pending'}</span>
      </span>
    </button>
  );
}

function NavActions({ onBack, onNext, nextLabel, disabled = false }) {
  return (
    <div className="bb-nav">
      {onBack ? <button type="button" className="bb-soft" onClick={onBack}>Back</button> : null}
      <button type="button" className="bb-action" onClick={onNext} disabled={disabled}>{nextLabel}</button>
    </div>
  );
}

function Metric({ label, value, tone = '' }) {
  return <div className={`bb-metric ${tone}`}><span>{label}</span><b>{value}</b></div>;
}

function MiniStat({ label, value, icon: Icon }) {
  return <div className="bb-mini"><Icon /><span>{label}</span><b>{value}</b></div>;
}

function Info({ label, value }) {
  return <div className="bb-info"><span>{label}</span><b>{value}</b></div>;
}

function getDefaultVariableValue(variable) {
  if (variable === '1') return '{{lead_name}}';
  if (variable === '2') return '{{school_name}}';
  if (variable === '3') return '{{phone}}';
  return `Sample ${variable}`;
}
