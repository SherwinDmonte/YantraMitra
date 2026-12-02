import { FileText, LoaderCircle, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useApi } from '../../hooks/useApi';
import { parseApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { MAX_UPLOAD_MB, titleFromFilename } from '../../lib/documents';
import { toast } from '../../lib/toast';
import { documentService } from '../../services/document.service';
import { Badge, Button, Spinner } from '../ui';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Optional: restrict the analysis to specific indexed documents, or upload a new
 * manual right here (it is indexed before the analysis can use it).
 * `uploadMeta` links an upload to the machine being troubleshot.
 */
export function DocumentPicker({ selected, onChange, uploadMeta, onBusyChange }) {
  const { data, loading, reload } = useApi(
    (signal) => documentService.list({ status: 'indexed', limit: 100 }, { signal }),
    [],
  );
  const documents = data?.documents ?? [];
  const fileRef = useRef(null);
  const [upload, setUpload] = useState(null); // { name, stage, progress }

  useEffect(() => onBusyChange?.(Boolean(upload)), [upload, onBusyChange]);

  const toggle = (id) =>
    onChange(selected.includes(id) ? selected.filter((d) => d !== id) : [...selected, id]);

  const onFile = async (file) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Only PDF files can be uploaded');
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      toast.error(`The file is larger than ${MAX_UPLOAD_MB} MB`);
      return;
    }
    setUpload({ name: file.name, stage: 'Uploading', progress: 0 });
    try {
      const result = await documentService.upload(
        file,
        { title: titleFromFilename(file.name), docType: 'manual', ...uploadMeta },
        { onProgress: (progress) => setUpload((u) => u && { ...u, progress }) },
      );
      const id = result.data.document.id;
      setUpload((u) => u && { ...u, stage: 'Indexing', progress: 100 });
      // Wait until the document is searchable (extraction + embeddings).
      for (let i = 0; i < 400; i += 1) {
        const { document } = await documentService.get(id);
        if (document.status === 'indexed') {
          toast.success(`${document.title} is indexed and selected`);
          onChange([...selected, id]);
          reload();
          return;
        }
        if (document.status === 'failed') {
          toast.error(document.processingError || 'The document could not be indexed');
          return;
        }
        await sleep(1500);
      }
      toast.error('Indexing is taking longer than expected; check the Documents page');
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setUpload(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-steel-700">
          Limit to specific documents <span className="font-normal text-steel-500">(optional)</span>
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={Upload}
          disabled={Boolean(upload)}
          onClick={() => fileRef.current?.click()}
        >
          Upload a manual
        </Button>
      </div>

      {upload && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          <span className="truncate">
            {upload.stage} {upload.name}
            {upload.stage === 'Uploading' ? ` (${upload.progress}%)` : ' - this can take a minute'}
          </span>
        </div>
      )}

      {loading && !data ? (
        <Spinner />
      ) : documents.length === 0 ? (
        <p className="rounded-lg border border-dashed border-steel-300 px-3 py-3 text-sm text-steel-500">
          No indexed documents yet. All your documents are searched by default; upload a manual to
          add one.
        </p>
      ) : (
        <ul className="max-h-56 divide-y divide-steel-100 overflow-y-auto rounded-lg border border-steel-200">
          {documents.map((doc) => {
            const checked = selected.includes(doc.id);
            return (
              <li key={doc.id}>
                <label
                  className={cn(
                    'flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-steel-50',
                    checked && 'bg-brand-50/60',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(doc.id)}
                    className="size-4 rounded border-steel-300 text-brand-600 focus:ring-brand-500"
                  />
                  <FileText className="size-4 shrink-0 text-steel-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-steel-800">{doc.title}</span>
                  {(doc.manufacturer || doc.model) && (
                    <Badge tone="neutral">
                      {[doc.manufacturer, doc.model].filter(Boolean).join(' ')}
                    </Badge>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1.5 text-xs text-steel-500">
        {selected.length
          ? `Only the ${selected.length} selected document${selected.length > 1 ? 's' : ''} will be searched.`
          : 'Nothing selected: all your indexed documents are searched.'}
      </p>
    </div>
  );
}
