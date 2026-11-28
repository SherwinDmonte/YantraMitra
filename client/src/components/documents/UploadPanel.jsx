import { FileText, FileUp, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';

import { useApi } from '../../hooks/useApi';
import { parseApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { MACHINE_CATEGORIES } from '../../lib/constants';
import { DOCUMENT_TYPES, formatBytes, MAX_UPLOAD_MB, titleFromFilename } from '../../lib/documents';
import { machineTitle } from '../../lib/machine';
import { toast } from '../../lib/toast';
import { documentService } from '../../services/document.service';
import { machineService } from '../../services/machine.service';
import { Alert, Button, Card, CardBody, CardHeader, Input, Select } from '../ui';

const EMPTY = {
  title: '',
  docType: 'manual',
  machine: '',
  manufacturer: '',
  model: '',
  category: '',
  revision: '',
  previousRevision: '',
};

function validateFile(file) {
  if (!file) return 'Choose a PDF file';
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) {
    return 'Only PDF files can be uploaded';
  }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `File is larger than ${MAX_UPLOAD_MB} MB`;
  if (file.size === 0) return 'The file is empty';
  return null;
}

/** Upload form: drag & drop a PDF, describe it, track upload progress. */
export function UploadPanel({ onUploaded, existingDocuments = [] }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(null);

  const { data: machineData } = useApi(
    (signal) => machineService.list({ limit: 100, sort: 'name' }, { signal }),
    [],
  );
  const machines = machineData?.machines ?? [];

  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const onChange = (e) => set(e.target.name, e.target.value);

  const chooseFile = (candidate) => {
    const error = validateFile(candidate);
    setErrors((e) => ({ ...e, file: error ?? undefined }));
    setFormError('');
    if (error) return;
    setFile(candidate);
    if (!form.title) set('title', titleFromFilename(candidate.name).slice(0, 200));
  };

  const onMachineChange = (id) => {
    const m = machines.find((x) => x.id === id);
    // Pre-fill identifying details from the selected machine (still editable).
    setForm((f) => ({
      ...f,
      machine: id,
      manufacturer: m ? m.manufacturer : f.manufacturer,
      model: m ? m.model : f.model,
      category: m ? m.category : f.category,
    }));
  };

  const reset = () => {
    setFile(null);
    setForm(EMPTY);
    setErrors({});
    setFormError('');
    setProgress(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    const fileError = validateFile(file);
    if (fileError) {
      setErrors({ file: fileError });
      return;
    }
    setFormError('');
    setProgress(0);
    try {
      const result = await documentService.upload(file, form, { onProgress: setProgress });
      if (result.data.processing?.queued) toast.success('Uploaded. Processing has started.');
      else toast.error(result.data.processing?.error ?? 'Uploaded, but processing could not start');
      onUploaded?.(result.data.document);
      reset();
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(fieldErrors);
      setFormError(message);
      setProgress(null);
    }
  };

  const uploading = progress !== null;

  return (
    <Card>
      <CardHeader
        title="Upload a document"
        description="PDF manuals, maintenance reports, troubleshooting guides and specifications"
        icon={Upload}
      />
      <CardBody>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {formError && <Alert>{formError}</Alert>}

          {/* Drop zone */}
          {!file ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                chooseFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-8 text-center transition-colors',
                dragging ? 'border-brand-500 bg-brand-50' : 'border-steel-300 bg-steel-50',
                errors.file && 'border-danger-500',
              )}
            >
              <FileUp className="size-8 text-steel-400" aria-hidden="true" />
              <p className="mt-2 text-sm text-steel-700">
                Drag a PDF here, or{' '}
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="font-semibold text-brand-600 hover:text-brand-700"
                >
                  browse
                </button>
              </p>
              <p className="mt-1 text-xs text-steel-500">
                PDF only · up to {MAX_UPLOAD_MB} MB · text-based PDFs (scans are not supported yet)
              </p>
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                aria-label="Choose PDF file"
                onChange={(e) => chooseFile(e.target.files?.[0])}
              />
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-lg border border-steel-200 bg-steel-50 px-3 py-2.5">
              <FileText className="size-8 shrink-0 text-danger-500" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-steel-900">{file.name}</p>
                <p className="text-xs text-steel-500">{formatBytes(file.size)}</p>
              </div>
              {!uploading && (
                <button
                  type="button"
                  onClick={reset}
                  className="rounded-md p-1 text-steel-400 hover:bg-steel-200 hover:text-steel-700"
                  aria-label="Remove file"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          )}
          {errors.file && (
            <p className="-mt-2 text-xs font-medium text-danger-500" role="alert">
              {errors.file}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Title"
              name="title"
              value={form.title}
              onChange={onChange}
              error={errors.title}
              placeholder="Defaults to the file name"
              className="sm:col-span-2"
            />
            <Select
              label="Document type"
              name="docType"
              options={DOCUMENT_TYPES}
              value={form.docType}
              onChange={onChange}
              error={errors.docType}
            />
            <Select
              label="Machine"
              name="machine"
              placeholder="Not linked to a machine"
              options={machines.map((m) => ({ value: m.id, label: machineTitle(m) }))}
              value={form.machine}
              onChange={(e) => onMachineChange(e.target.value)}
              error={errors.machine}
              hint="Linking fills in manufacturer, model and category"
            />
            <Input
              label="Manufacturer"
              name="manufacturer"
              value={form.manufacturer}
              onChange={onChange}
              error={errors.manufacturer}
              placeholder="e.g. Haas"
            />
            <Input
              label="Model"
              name="model"
              value={form.model}
              onChange={onChange}
              error={errors.model}
              placeholder="e.g. ST-20"
            />
            <Select
              label="Machine category"
              name="category"
              placeholder="Not specified"
              options={MACHINE_CATEGORIES}
              value={form.category}
              onChange={onChange}
              error={errors.category}
            />
            <Input
              label="Revision / edition"
              name="revision"
              value={form.revision}
              onChange={onChange}
              error={errors.revision}
              placeholder="e.g. Rev C, 2024 edition"
            />
            {existingDocuments.length > 0 && (
              <Select
                label="Replaces an earlier revision"
                name="previousRevision"
                placeholder="No (new document)"
                options={existingDocuments.map((d) => ({
                  value: d.id,
                  label: `${d.title}${d.revision ? ` (${d.revision})` : ''}`,
                }))}
                value={form.previousRevision}
                onChange={onChange}
                error={errors.previousRevision}
                className="sm:col-span-2"
              />
            )}
          </div>

          {uploading && (
            <div aria-live="polite">
              <div className="mb-1 flex justify-between text-xs text-steel-600">
                <span>{progress < 100 ? 'Uploading…' : 'Finishing upload…'}</span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-steel-200"
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Upload progress"
              >
                <div
                  className="h-full rounded-full bg-brand-500 transition-[width]"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            {file && !uploading && (
              <Button variant="secondary" onClick={reset}>
                Clear
              </Button>
            )}
            <Button type="submit" leftIcon={Upload} loading={uploading} disabled={!file}>
              Upload and index
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
